"use client";

export interface VideoMetadataProbe {
  durationSeconds: number;
  width: number;
  height: number;
  aspectRatio: number;
}

/**
 * Probes an actual video File in the browser to confirm playback compatibility
 * and extract real duration and dimensions.
 */
export function probeVideoMetadata(file: File): Promise<VideoMetadataProbe> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute("src");
      video.load();
    };

    video.onloadedmetadata = () => {
      const duration = video.duration;
      const width = video.videoWidth;
      const height = video.videoHeight;
      cleanup();

      if (!Number.isFinite(duration) || duration <= 0 || width <= 0 || height <= 0) {
        reject(new Error("Video stream could not be decoded by this browser."));
        return;
      }

      resolve({
        durationSeconds: duration,
        width,
        height,
        aspectRatio: width / height,
      });
    };

    video.onerror = () => {
      cleanup();
      reject(new Error("Unsupported codec or unreadable video file. Use MP4 (H.264/AAC) or WebM."));
    };

    video.src = objectUrl;
  });
}

/**
 * Captures a JPEG thumbnail frame from a video File at a chosen timestamp.
 */
export function captureVideoFrame(file: File, atSeconds: number = 1): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute("src");
      video.load();
    };

    video.onloadedmetadata = () => {
      const target = Math.min(Math.max(0, atSeconds), Math.max(0, video.duration - 0.1));
      video.currentTime = Number.isFinite(target) ? target : 0;
    };

    video.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        const maxWidth = 720;
        const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          cleanup();
          reject(new Error("Canvas unavailable for thumbnail capture."));
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            cleanup();
            if (!blob) {
              reject(new Error("Could not encode thumbnail."));
              return;
            }
            resolve(blob);
          },
          "image/jpeg",
          0.84
        );
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    video.onerror = () => {
      cleanup();
      reject(new Error("Could not decode video frame."));
    };

    video.src = objectUrl;
  });
}

export interface ResumableUploadHandle {
  promise: Promise<void>;
  abort: () => void;
}

const MULTIPART_THRESHOLD_BYTES = 20 * 1024 * 1024; // 20 MB
const PART_SIZE_BYTES = 8 * 1024 * 1024; // 8 MB per part (R2 minimum is 5 MB except last part)

interface StoredMultipartCheckpoint {
  uploadId: string;
  parts: Array<{ PartNumber: number; ETag: string }>;
}

function checkpointKey(objectKey: string, size: number): string {
  return `oops-r2-mpu:${objectKey}:${size}`;
}

function putBlobViaXhr(params: {
  url: string;
  blob: Blob;
  contentType?: string;
  onProgress?: (loaded: number, total: number) => void;
  registerXhr?: (xhr: XMLHttpRequest) => void;
}): Promise<{ etag: string | null }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    params.registerXhr?.(xhr);

    xhr.open("PUT", params.url, true);
    if (params.contentType) {
      xhr.setRequestHeader("Content-Type", params.contentType);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        params.onProgress?.(ev.loaded, ev.total);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = xhr.getResponseHeader("ETag");
        resolve({ etag });
      } else {
        reject(new Error(`Storage upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error while uploading to storage."));
    xhr.onabort = () => reject(new Error("Upload cancelled."));
    xhr.send(params.blob);
  });
}

async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  shouldAbort: () => boolean,
  maxAttempts: number = 3
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (shouldAbort()) throw new Error("Upload cancelled.");
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : "";
      if (msg === "Upload cancelled.") throw err;
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 1000 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Upload failed.");
}

/**
 * Uploads videos, thumbnails, or captions directly from the browser to Cloudflare R2
 * using presigned PUT for smaller assets and resumable multipart upload for large videos.
 */
export function startR2Upload(params: {
  kind: "videos" | "thumbnails" | "captions";
  objectKey: string;
  file: Blob;
  contentType: string;
  onProgress?: (bytesUploaded: number, bytesTotal: number) => void;
}): ResumableUploadHandle {
  let aborted = false;
  let activeXhr: XMLHttpRequest | null = null;

  const promise = (async () => {
    const totalBytes = params.file.size;

    // Single PUT path for thumbnails, captions, and videos <= 20 MB
    if (params.kind !== "videos" || totalBytes <= MULTIPART_THRESHOLD_BYTES) {
      await retryWithBackoff(async () => {
        const signRes = await fetch("/api/storage/presign-put", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: params.kind,
            key: params.objectKey,
            contentType: params.contentType,
          }),
        });
        const signData = (await signRes.json()) as { url?: string; error?: string };
        if (!signRes.ok || !signData.url) {
          throw new Error(signData.error || "Unable to authorize storage upload.");
        }

        await putBlobViaXhr({
          url: signData.url,
          blob: params.file,
          contentType: params.contentType,
          onProgress: (loaded, total) => params.onProgress?.(loaded, total || totalBytes),
          registerXhr: (xhr) => {
            activeXhr = xhr;
          },
        });
      }, () => aborted);
      return;
    }

    // Resumable Multipart Upload for videos > 20 MB
    const storageKey = checkpointKey(params.objectKey, totalBytes);
    let checkpoint: StoredMultipartCheckpoint | null = null;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        checkpoint = JSON.parse(raw) as StoredMultipartCheckpoint;
      }
    } catch {
      checkpoint = null;
    }

    if (!checkpoint?.uploadId) {
      const createRes = await fetch("/api/storage/multipart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          key: params.objectKey,
          contentType: params.contentType,
        }),
      });
      const createData = (await createRes.json()) as { uploadId?: string; error?: string };
      if (!createRes.ok || !createData.uploadId) {
        throw new Error(createData.error || "Unable to start multipart upload.");
      }
      checkpoint = { uploadId: createData.uploadId, parts: [] };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(checkpoint));
      } catch {
        // Ignore storage quota errors
      }
    }

    const completedMap = new Map<number, string>(
      checkpoint.parts.map((p) => [p.PartNumber, p.ETag])
    );
    const totalParts = Math.ceil(totalBytes / PART_SIZE_BYTES);

    const calcUploadedBase = () => {
      let sum = 0;
      for (const partNum of completedMap.keys()) {
        const start = (partNum - 1) * PART_SIZE_BYTES;
        const end = Math.min(totalBytes, start + PART_SIZE_BYTES);
        sum += end - start;
      }
      return sum;
    };

    params.onProgress?.(calcUploadedBase(), totalBytes);

    for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
      if (aborted) throw new Error("Upload cancelled.");
      if (completedMap.has(partNumber)) continue;

      const start = (partNumber - 1) * PART_SIZE_BYTES;
      const end = Math.min(totalBytes, start + PART_SIZE_BYTES);
      const chunk = params.file.slice(start, end);
      const baseBytes = calcUploadedBase();

      const etag = await retryWithBackoff(async () => {
        const partSignRes = await fetch("/api/storage/multipart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "sign-part",
            key: params.objectKey,
            uploadId: checkpoint!.uploadId,
            partNumber,
          }),
        });
        const partSignData = (await partSignRes.json()) as { url?: string; error?: string };
        if (!partSignRes.ok || !partSignData.url) {
          throw new Error(partSignData.error || "Unable to sign upload chunk.");
        }

        const res = await putBlobViaXhr({
          url: partSignData.url,
          blob: chunk,
          onProgress: (loaded) => {
            params.onProgress?.(Math.min(totalBytes, baseBytes + loaded), totalBytes);
          },
          registerXhr: (xhr) => {
            activeXhr = xhr;
          },
        });

        if (!res.etag) {
          throw new Error(
            "Missing ETag header from Cloudflare R2 response. Ensure R2 CORS exposes ETag."
          );
        }
        return res.etag;
      }, () => aborted);

      completedMap.set(partNumber, etag);
      const updatedCheckpoint: StoredMultipartCheckpoint = {
        uploadId: checkpoint.uploadId,
        parts: Array.from(completedMap.entries()).map(([PartNumber, ETag]) => ({
          PartNumber,
          ETag,
        })),
      };
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(updatedCheckpoint));
      } catch {
        // Ignore storage errors
      }
      params.onProgress?.(calcUploadedBase(), totalBytes);
    }

    const completeParts = Array.from(completedMap.entries()).map(([PartNumber, ETag]) => ({
      PartNumber,
      ETag,
    }));

    const completeRes = await fetch("/api/storage/multipart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "complete",
        key: params.objectKey,
        uploadId: checkpoint.uploadId,
        parts: completeParts,
      }),
    });
    if (!completeRes.ok) {
      const completeErr = (await completeRes.json().catch(() => ({}))) as { error?: string };
      throw new Error(completeErr.error || "Failed to finalize multipart upload.");
    }

    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Ignore
    }
  })();

  return {
    promise,
    abort: () => {
      aborted = true;
      activeXhr?.abort();
    },
  };
}
