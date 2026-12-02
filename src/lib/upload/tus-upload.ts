"use client";

import * as tus from "tus-js-client";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseUrl } from "@/lib/env";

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

/**
 * Uploads a file directly to Supabase Storage via TUS resumable upload (6 MB chunks).
 */
export function startResumableStorageUpload(params: {
  bucket: "videos" | "thumbnails" | "captions";
  objectPath: string;
  file: Blob;
  contentType: string;
  onProgress?: (bytesUploaded: number, bytesTotal: number) => void;
}): ResumableUploadHandle {
  let uploadInstance: tus.Upload | null = null;
  let aborted = false;

  const promise = (async () => {
    const supabase = createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      throw new Error("Active session required to upload files.");
    }

    const endpoint = `${getSupabaseUrl()}/storage/v1/upload/resumable`;

    await new Promise<void>((resolve, reject) => {
      if (aborted) {
        reject(new Error("Upload cancelled."));
        return;
      }

      uploadInstance = new tus.Upload(params.file, {
        endpoint,
        retryDelays: [0, 3000, 5000, 10000, 20000],
        headers: {
          authorization: `Bearer ${session.access_token}`,
          "x-upsert": "true",
        },
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        chunkSize: 6 * 1024 * 1024,
        metadata: {
          bucketName: params.bucket,
          objectName: params.objectPath,
          contentType: params.contentType,
          cacheControl: "3600",
        },
        onError: (error) => {
          reject(error instanceof Error ? error : new Error(String(error)));
        },
        onProgress: (bytesUploaded, bytesTotal) => {
          params.onProgress?.(bytesUploaded, bytesTotal);
        },
        onSuccess: () => {
          resolve();
        },
      });

      uploadInstance.findPreviousUploads().then((previousUploads) => {
        if (aborted) {
          reject(new Error("Upload cancelled."));
          return;
        }
        if (previousUploads.length > 0 && previousUploads[0]) {
          uploadInstance?.resumeFromPreviousUpload(previousUploads[0]);
        }
        uploadInstance?.start();
      });
    });
  })();

  return {
    promise,
    abort: () => {
      aborted = true;
      uploadInstance?.abort();
    },
  };
}
