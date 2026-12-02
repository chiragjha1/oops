"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import Link from "next/link";
import { Upload, X, Plus, RotateCw, Trash2, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { getMaxVideoSizeBytes } from "@/lib/env";
import {
  ALLOWED_CAPTION_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  convertSrtToVtt,
  formatDuration,
  sanitizeTags,
  slugify,
  validateVideoFileBasics,
  verifyVideoMagicBytes,
} from "@/lib/videos/validation";
import {
  captureVideoFrame,
  probeVideoMetadata,
  startR2Upload,
  type ResumableUploadHandle,
  type VideoMetadataProbe,
} from "@/lib/upload/r2-upload";
import type { SubjectRow, TopicRow } from "@/types/domain";

interface RecallDraft {
  question: string;
  answer: string;
  timestampSeconds: string;
}

interface BulkQueueItem {
  localId: string;
  file: File;
  meta: VideoMetadataProbe | null;
  title: string;
  topicName: string;
  recallQuestion: string;
  recallAnswer: string;
  videoId: string | null;
  storagePath: string | null;
  progress: number;
  status: "queued" | "validating" | "uploading" | "done" | "error" | "cancelled";
  error: string | null;
}

export function UploadWorkspace({
  userId,
  initialSubjects,
  initialTopics,
}: {
  userId: string;
  userRole?: "student" | "admin";
  initialSubjects: SubjectRow[];
  initialTopics: TopicRow[];
}) {
  const maxVideoSizeBytes = useMemo(() => getMaxVideoSizeBytes(), []);
  const [mode, setMode] = useState<"single" | "bulk">("single");
  const [subjects, setSubjects] = useState<SubjectRow[]>(initialSubjects);
  const [topics, setTopics] = useState<TopicRow[]>(initialTopics);

  // Single upload state
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [videoMeta, setVideoMeta] = useState<VideoMetadataProbe | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [subjectId, setSubjectId] = useState(initialSubjects[0]?.id ?? "");
  const [newSubjectName, setNewSubjectName] = useState("");
  const [selectedTopicId, setSelectedTopicId] = useState("");
  const [newTopicName, setNewTopicName] = useState("");
  const [semester, setSemester] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [captionFile, setCaptionFile] = useState<File | null>(null);
  const [customThumbFile, setCustomThumbFile] = useState<File | null>(null);
  const [capturedThumbBlob, setCapturedThumbBlob] = useState<Blob | null>(null);
  const [capturedThumbUrl, setCapturedThumbUrl] = useState<string | null>(null);
  const [recallQuestions, setRecallQuestions] = useState<RecallDraft[]>([]);

  const [singleVideoId, setSingleVideoId] = useState<string | null>(null);
  const [singleStoragePath, setSingleStoragePath] = useState<string | null>(null);
  const [singleStatus, setSingleStatus] = useState<
    "idle" | "uploading" | "done" | "error" | "cancelled"
  >("idle");
  const [singleProgress, setSingleProgress] = useState(0);
  const [singleError, setSingleError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const singleUploadHandleRef = useRef<ResumableUploadHandle | null>(null);

  // Bulk upload state
  const [bulkSubjectId, setBulkSubjectId] = useState(initialSubjects[0]?.id ?? "");
  const [bulkNewSubjectName, setBulkNewSubjectName] = useState("");
  const [bulkSemester, setBulkSemester] = useState("");
  const [bulkItems, setBulkItems] = useState<BulkQueueItem[]>([]);
  const [bulkRunning, setBulkRunning] = useState(false);
  const bulkHandlesRef = useRef<Map<string, ResumableUploadHandle>>(new Map());

  const ensureSubjectId = useCallback(
    async (
      selectedId: string,
      rawSubjectName: string,
      semValue: number | null
    ): Promise<string> => {
      if (selectedId) return selectedId;
      const trimmed = rawSubjectName.trim();
      if (!trimmed) {
        throw new Error("Subject is required.");
      }

      const slug = slugify(trimmed);
      const existing = subjects.find((s) => s.slug === slug);
      if (existing) return existing.id;

      const res = await fetch("/api/subjects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, semester: semValue }),
      });

      const data = (await res.json()) as { subject?: SubjectRow; error?: string };
      if (!res.ok || !data.subject) {
        throw new Error(data.error || "Unable to create subject.");
      }

      setSubjects((prev) =>
        prev.some((s) => s.id === data.subject!.id)
          ? prev
          : [...prev, data.subject!].sort((a, b) => a.name.localeCompare(b.name))
      );
      return data.subject.id;
    },
    [subjects]
  );

  const subjectTopics = useMemo(
    () => topics.filter((t) => t.subject_id === subjectId),
    [topics, subjectId]
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (capturedThumbUrl) URL.revokeObjectURL(capturedThumbUrl);
    };
  }, [previewUrl, capturedThumbUrl]);

  const ensureTopicId = useCallback(
    async (targetSubjectId: string, topicId: string, rawTopicName: string): Promise<string | null> => {
      if (topicId) return topicId;
      const trimmed = rawTopicName.trim();
      if (!trimmed) return null;

      const slug = slugify(trimmed);
      if (!slug) return null;

      const existing = topics.find(
        (t) => t.subject_id === targetSubjectId && t.slug === slug
      );
      if (existing) return existing.id;

      const supabase = createClient();
      const { data: created, error } = await supabase
        .from("topics")
        .insert({
          subject_id: targetSubjectId,
          name: trimmed,
          slug,
          created_by: userId,
        })
        .select("*")
        .single();

      if (error) {
        const { data: fallback } = await supabase
          .from("topics")
          .select("*")
          .eq("subject_id", targetSubjectId)
          .eq("slug", slug)
          .maybeSingle();
        if (fallback) {
          setTopics((prev) => (prev.some((p) => p.id === fallback.id) ? prev : [...prev, fallback]));
          return fallback.id;
        }
        return null;
      }

      setTopics((prev) => [...prev, created]);
      return created.id;
    },
    [topics, userId]
  );

  const handleSelectSingleFile = async (file: File) => {
    setSingleError(null);
    setSingleStatus("idle");
    setSingleProgress(0);
    setSingleVideoId(null);
    setSingleStoragePath(null);

    const basic = validateVideoFileBasics({
      mimeType: file.type,
      sizeBytes: file.size,
      maxSizeBytes: maxVideoSizeBytes,
    });
    if (!basic.valid) {
      setSingleError(basic.reason ?? "Invalid video file.");
      return;
    }

    const magic = await verifyVideoMagicBytes(file);
    if (!magic.valid) {
      setSingleError("File signature does not match a supported MP4, MOV, or WebM container.");
      return;
    }

    try {
      const meta = await probeVideoMetadata(file);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const nextPreview = URL.createObjectURL(file);
      setVideoFile(file);
      setPreviewUrl(nextPreview);
      setVideoMeta(meta);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
      }

      // Generate initial frame thumbnail automatically
      try {
        const frameBlob = await captureVideoFrame(file, Math.min(1, meta.durationSeconds * 0.2));
        if (capturedThumbUrl) URL.revokeObjectURL(capturedThumbUrl);
        setCapturedThumbBlob(frameBlob);
        setCapturedThumbUrl(URL.createObjectURL(frameBlob));
      } catch {
        setCapturedThumbBlob(null);
      }
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : "Could not read video file.");
    }
  };

  const handleCaptureCurrentFrame = async () => {
    if (!videoFile) return;
    const atTime = previewVideoRef.current?.currentTime ?? 1;
    try {
      const frameBlob = await captureVideoFrame(videoFile, atTime);
      if (capturedThumbUrl) URL.revokeObjectURL(capturedThumbUrl);
      setCustomThumbFile(null);
      setCapturedThumbBlob(frameBlob);
      setCapturedThumbUrl(URL.createObjectURL(frameBlob));
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : "Could not capture frame.");
    }
  };

  const handleSinglePublish = async () => {
    if (!videoFile || !videoMeta) {
      setSingleError("Select a valid video file first.");
      return;
    }
    if (!title.trim()) {
      setSingleError("Title is required.");
      return;
    }
    if (!subjectId && !newSubjectName.trim()) {
      setSingleError("Subject is required.");
      return;
    }

    setSingleError(null);
    setSingleStatus("uploading");

    const supabase = createClient();
    const videoId = singleVideoId ?? crypto.randomUUID();
    const ext = videoFile.name.split(".").pop()?.toLowerCase() || "mp4";
    const storagePath = singleStoragePath ?? `videos/${userId}/${videoId}/video.${ext}`;

    setSingleVideoId(videoId);
    setSingleStoragePath(storagePath);

    try {
      const parsedSemester = semester ? Number(semester) : null;
      const resolvedSubjectId = await ensureSubjectId(subjectId, newSubjectName, parsedSemester);
      setSubjectId(resolvedSubjectId);
      const resolvedTopicId = await ensureTopicId(resolvedSubjectId, selectedTopicId, newTopicName);
      const tags = sanitizeTags(tagsInput);

      // Create draft/uploading record if first attempt
      if (!singleVideoId) {
        const { error: insertErr } = await supabase.from("videos").insert({
          id: videoId,
          uploader_id: userId,
          title: title.trim(),
          description: description.trim() || null,
          subject_id: resolvedSubjectId,
          topic_id: resolvedTopicId,
          semester: parsedSemester,
          tags,
          storage_path: storagePath,
          mime_type: videoFile.type,
          file_size_bytes: videoFile.size,
          duration_seconds: videoMeta.durationSeconds,
          width: videoMeta.width,
          height: videoMeta.height,
          processing_state: "uploading",
          publication_state: "draft",
        });

        if (insertErr) {
          throw new Error(insertErr.message);
        }
      }

      // 1. Upload video directly to Cloudflare R2
      const videoHandle = startR2Upload({
        kind: "videos",
        objectKey: storagePath,
        file: videoFile,
        contentType: videoFile.type,
        onProgress: (uploaded, total) => {
          if (total > 0) {
            setSingleProgress(Math.round((uploaded / total) * 100));
          }
        },
      });
      singleUploadHandleRef.current = videoHandle;
      await videoHandle.promise;
      singleUploadHandleRef.current = null;

      // 2. Upload thumbnail directly to Cloudflare R2
      let thumbnailPath: string | null = null;
      const thumbBlob: Blob | null = customThumbFile ?? capturedThumbBlob;
      if (thumbBlob) {
        const thumbType = customThumbFile?.type || "image/jpeg";
        const thumbExt =
          thumbType === "image/png" ? "png" : thumbType === "image/webp" ? "webp" : "jpg";
        thumbnailPath = `thumbnails/${userId}/${videoId}/thumb.${thumbExt}`;
        try {
          await startR2Upload({
            kind: "thumbnails",
            objectKey: thumbnailPath,
            file: thumbBlob,
            contentType: thumbType,
          }).promise;
        } catch {
          thumbnailPath = null;
        }
      }

      // 3. Upload optional captions directly to Cloudflare R2 (convert SRT -> WebVTT if needed)
      let captionPath: string | null = null;
      if (captionFile) {
        let vttContent = await captionFile.text();
        if (
          captionFile.name.toLowerCase().endsWith(".srt") ||
          !vttContent.trimStart().startsWith("WEBVTT")
        ) {
          vttContent = convertSrtToVtt(vttContent);
        }
        captionPath = `captions/${userId}/${videoId}/captions.vtt`;
        const vttBlob = new Blob([vttContent], { type: "text/vtt" });
        try {
          await startR2Upload({
            kind: "captions",
            objectKey: captionPath,
            file: vttBlob,
            contentType: "text/vtt",
          }).promise;
        } catch {
          captionPath = null;
        }
      }

      // 4. Insert optional recall questions
      const validQuestions = recallQuestions
        .map((q, index) => ({
          video_id: videoId,
          question: q.question.trim(),
          answer: q.answer.trim(),
          timestamp_seconds:
            q.timestampSeconds.trim() !== "" && Number.isFinite(Number(q.timestampSeconds))
              ? Math.max(0, Number(q.timestampSeconds))
              : null,
          display_order: index,
        }))
        .filter((q) => q.question.length > 0 && q.answer.length > 0);

      if (validQuestions.length > 0) {
        await supabase.from("recall_questions").delete().eq("video_id", videoId);
        const { error: qErr } = await supabase.from("recall_questions").insert(validQuestions);
        if (qErr) throw new Error(qErr.message);
      }

      // 5. Mark ready + published only after every asset succeeded
      const { error: publishErr } = await supabase
        .from("videos")
        .update({
          title: title.trim(),
          description: description.trim() || null,
          subject_id: resolvedSubjectId,
          topic_id: resolvedTopicId,
          semester: parsedSemester,
          tags,
          thumbnail_path: thumbnailPath,
          caption_path: captionPath,
          processing_state: "ready",
          publication_state: "published",
        })
        .eq("id", videoId);

      if (publishErr) throw new Error(publishErr.message);

      setSingleProgress(100);
      setSingleStatus("done");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Upload failed.";
      if (message === "Upload cancelled.") {
        setSingleStatus("cancelled");
      } else {
        setSingleStatus("error");
        setSingleError(message);
      }
      if (singleVideoId) {
        await supabase
          .from("videos")
          .update({ processing_state: "failed" })
          .eq("id", singleVideoId);
      }
    }
  };

  const handleCancelSingle = () => {
    singleUploadHandleRef.current?.abort();
    setSingleStatus("cancelled");
  };

  const resetSingleForm = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (capturedThumbUrl) URL.revokeObjectURL(capturedThumbUrl);
    setVideoFile(null);
    setPreviewUrl(null);
    setVideoMeta(null);
    setTitle("");
    setDescription("");
    setSelectedTopicId("");
    setNewTopicName("");
    setTagsInput("");
    setCaptionFile(null);
    setCustomThumbFile(null);
    setCapturedThumbBlob(null);
    setCapturedThumbUrl(null);
    setRecallQuestions([]);
    setSingleVideoId(null);
    setSingleStoragePath(null);
    setSingleStatus("idle");
    setSingleProgress(0);
    setSingleError(null);
  };

  // Bulk handlers
  const handleAddBulkFiles = async (files: FileList | File[]) => {
    const incoming = Array.from(files);
    const additions: BulkQueueItem[] = [];

    for (const file of incoming) {
      const localId = crypto.randomUUID();
      const basic = validateVideoFileBasics({
        mimeType: file.type,
        sizeBytes: file.size,
        maxSizeBytes: maxVideoSizeBytes,
      });

      if (!basic.valid) {
        additions.push({
          localId,
          file,
          meta: null,
          title: file.name.replace(/\.[^.]+$/, ""),
          topicName: "",
          recallQuestion: "",
          recallAnswer: "",
          videoId: null,
          storagePath: null,
          progress: 0,
          status: "error",
          error: basic.reason ?? "Invalid video",
        });
        continue;
      }

      const magic = await verifyVideoMagicBytes(file);
      if (!magic.valid) {
        additions.push({
          localId,
          file,
          meta: null,
          title: file.name.replace(/\.[^.]+$/, ""),
          topicName: "",
          recallQuestion: "",
          recallAnswer: "",
          videoId: null,
          storagePath: null,
          progress: 0,
          status: "error",
          error: "Unrecognized video container.",
        });
        continue;
      }

      try {
        const meta = await probeVideoMetadata(file);
        additions.push({
          localId,
          file,
          meta,
          title: file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
          topicName: "",
          recallQuestion: "",
          recallAnswer: "",
          videoId: null,
          storagePath: null,
          progress: 0,
          status: "queued",
          error: null,
        });
      } catch (err) {
        additions.push({
          localId,
          file,
          meta: null,
          title: file.name.replace(/\.[^.]+$/, ""),
          topicName: "",
          recallQuestion: "",
          recallAnswer: "",
          videoId: null,
          storagePath: null,
          progress: 0,
          status: "error",
          error: err instanceof Error ? err.message : "Unreadable video.",
        });
      }
    }

    setBulkItems((prev) => [...prev, ...additions]);
  };

  const uploadSingleBulkItem = async (
    item: BulkQueueItem,
    overrideSubjectId?: string
  ) => {
    const activeSubjectId = overrideSubjectId ?? bulkSubjectId;
    if (!item.meta || (!activeSubjectId && !bulkNewSubjectName.trim()) || !item.title.trim()) {
      setBulkItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId
            ? { ...p, status: "error", error: "Missing subject, title, or valid video metadata." }
            : p
        )
      );
      return;
    }

    const supabase = createClient();
    const videoId = item.videoId ?? crypto.randomUUID();
    const ext = item.file.name.split(".").pop()?.toLowerCase() || "mp4";
    const storagePath = item.storagePath ?? `videos/${userId}/${videoId}/video.${ext}`;

    setBulkItems((prev) =>
      prev.map((p) =>
        p.localId === item.localId
          ? { ...p, videoId, storagePath, status: "uploading", error: null }
          : p
      )
    );

    try {
      const parsedSemester = bulkSemester ? Number(bulkSemester) : null;
      const resolvedSubjectId = await ensureSubjectId(
        activeSubjectId,
        bulkNewSubjectName,
        parsedSemester
      );
      setBulkSubjectId(resolvedSubjectId);
      const resolvedTopicId = await ensureTopicId(resolvedSubjectId, "", item.topicName);

      if (!item.videoId) {
        const { error: insertErr } = await supabase.from("videos").insert({
          id: videoId,
          uploader_id: userId,
          title: item.title.trim(),
          subject_id: resolvedSubjectId,
          topic_id: resolvedTopicId,
          semester: parsedSemester,
          storage_path: storagePath,
          mime_type: item.file.type,
          file_size_bytes: item.file.size,
          duration_seconds: item.meta.durationSeconds,
          width: item.meta.width,
          height: item.meta.height,
          processing_state: "uploading",
          publication_state: "draft",
        });
        if (insertErr) throw new Error(insertErr.message);
      }

      const handle = startR2Upload({
        kind: "videos",
        objectKey: storagePath,
        file: item.file,
        contentType: item.file.type,
        onProgress: (uploaded, total) => {
          if (total > 0) {
            const pct = Math.round((uploaded / total) * 100);
            setBulkItems((prev) =>
              prev.map((p) => (p.localId === item.localId ? { ...p, progress: pct } : p))
            );
          }
        },
      });
      bulkHandlesRef.current.set(item.localId, handle);
      await handle.promise;
      bulkHandlesRef.current.delete(item.localId);

      // Capture frame thumbnail & upload to R2
      let thumbnailPath: string | null = null;
      try {
        const frame = await captureVideoFrame(item.file, Math.min(1, item.meta.durationSeconds * 0.2));
        thumbnailPath = `thumbnails/${userId}/${videoId}/thumb.jpg`;
        await startR2Upload({
          kind: "thumbnails",
          objectKey: thumbnailPath,
          file: frame,
          contentType: "image/jpeg",
        }).promise;
      } catch {
        thumbnailPath = null;
      }

      if (item.recallQuestion.trim() && item.recallAnswer.trim()) {
        await supabase.from("recall_questions").delete().eq("video_id", videoId);
        await supabase.from("recall_questions").insert({
          video_id: videoId,
          question: item.recallQuestion.trim(),
          answer: item.recallAnswer.trim(),
          display_order: 0,
        });
      }

      const { error: publishErr } = await supabase
        .from("videos")
        .update({
          title: item.title.trim(),
          topic_id: resolvedTopicId,
          semester: parsedSemester,
          thumbnail_path: thumbnailPath,
          processing_state: "ready",
          publication_state: "published",
        })
        .eq("id", videoId);

      if (publishErr) throw new Error(publishErr.message);

      setBulkItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId ? { ...p, status: "done", progress: 100 } : p
        )
      );
    } catch (err) {
      bulkHandlesRef.current.delete(item.localId);
      const msg = err instanceof Error ? err.message : "Upload failed.";
      setBulkItems((prev) =>
        prev.map((p) =>
          p.localId === item.localId
            ? {
                ...p,
                status: msg === "Upload cancelled." ? "cancelled" : "error",
                error: msg === "Upload cancelled." ? null : msg,
              }
            : p
        )
      );
    }
  };

  const handleUploadAllBulk = async () => {
    setBulkRunning(true);
    try {
      const parsedSemester = bulkSemester ? Number(bulkSemester) : null;
      const resolvedSubjectId = await ensureSubjectId(
        bulkSubjectId,
        bulkNewSubjectName,
        parsedSemester
      );
      setBulkSubjectId(resolvedSubjectId);

      const pending = bulkItems.filter(
        (i) => i.status === "queued" || i.status === "error" || i.status === "cancelled"
      );
      for (const item of pending) {
        await uploadSingleBulkItem(item, resolvedSubjectId);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Subject is required.";
      setBulkItems((prev) =>
        prev.map((p) =>
          p.status === "queued" ? { ...p, status: "error", error: msg } : p
        )
      );
    } finally {
      setBulkRunning(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    if (mode === "single") {
      const first = e.dataTransfer.files[0];
      if (first) void handleSelectSingleFile(first);
    } else {
      void handleAddBulkFiles(e.dataTransfer.files);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-5 py-8">
      <div className="flex items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Upload</h1>
        <div className="inline-flex border border-line-strong rounded-md p-0.5 bg-surface-secondary">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
              mode === "single"
                ? "bg-surface-primary text-ink-primary"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            Single
          </button>
          <button
            type="button"
            onClick={() => setMode("bulk")}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer ${
              mode === "bulk"
                ? "bg-surface-primary text-ink-primary"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            Bulk
          </button>
        </div>
      </div>

      {mode === "single" ? (
        <div className="space-y-6">
          {/* File Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`border border-dashed rounded-md p-6 text-center transition-colors ${
              dragActive
                ? "border-ink-primary bg-surface-secondary"
                : "border-line-strong bg-surface-primary"
            }`}
          >
            <input
              id="single-video-input"
              type="file"
              accept="video/mp4,video/webm,video/quicktime"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleSelectSingleFile(f);
              }}
            />
            <label
              htmlFor="single-video-input"
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <Upload className="w-6 h-6 text-ink-secondary" strokeWidth={1.6} />
              <span className="text-sm font-medium">
                {videoFile ? videoFile.name : "Select or drop a video"}
              </span>
              <span className="text-xs text-ink-muted">
                MP4 (H.264/AAC), MOV, or WebM up to {Math.round(maxVideoSizeBytes / (1024 * 1024))} MB
              </span>
            </label>
          </div>

          {previewUrl && videoMeta && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 items-start border border-line-subtle rounded-md p-4 bg-surface-secondary">
              <div>
                <video
                  ref={previewVideoRef}
                  src={previewUrl}
                  controls
                  playsInline
                  className="w-full max-h-80 bg-black rounded object-contain"
                />
                <div className="mt-2 flex items-center justify-between text-xs text-ink-secondary">
                  <span>
                    {videoMeta.width}x{videoMeta.height} · {formatDuration(videoMeta.durationSeconds)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCaptureCurrentFrame}
                    className="underline cursor-pointer text-ink-primary"
                  >
                    Use current frame as thumbnail
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-medium text-ink-secondary">Thumbnail</div>
                {customThumbFile ? (
                  <p className="text-xs text-ink-primary">{customThumbFile.name}</p>
                ) : capturedThumbUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={capturedThumbUrl}
                    alt="Video thumbnail preview"
                    className="w-28 h-40 object-cover rounded border border-line-subtle bg-black"
                  />
                ) : null}
                <div>
                  <label
                    htmlFor="custom-thumb-input"
                    className="inline-block text-xs underline cursor-pointer text-ink-secondary hover:text-ink-primary"
                  >
                    Upload custom image
                  </label>
                  <input
                    id="custom-thumb-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f && ALLOWED_IMAGE_MIME_TYPES.has(f.type)) {
                        setCustomThumbFile(f);
                      }
                    }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Metadata Form */}
          <div className="space-y-4">
            <div>
              <label htmlFor="video-title" className="block text-sm font-medium mb-1.5">
                Title *
              </label>
              <input
                id="video-title"
                type="text"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                placeholder="Concept title"
              />
            </div>

            <div>
              <label htmlFor="video-desc" className="block text-sm font-medium mb-1.5">
                Description
              </label>
              <textarea
                id="video-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full p-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                placeholder="Optional notes or context"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="video-subject" className="block text-sm font-medium mb-1.5">
                  Subject *
                </label>
                <select
                  id="video-subject"
                  value={subjectId}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    if (e.target.value) setNewSubjectName("");
                    setSelectedTopicId("");
                  }}
                  className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                >
                  <option value="">Enter new subject</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                {!subjectId && (
                  <input
                    type="text"
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    placeholder="New subject name *"
                    aria-label="New subject name"
                    className="mt-2 w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                  />
                )}
              </div>

              <div>
                <label htmlFor="video-topic" className="block text-sm font-medium mb-1.5">
                  Topic
                </label>
                <select
                  id="video-topic"
                  value={selectedTopicId}
                  onChange={(e) => {
                    setSelectedTopicId(e.target.value);
                    if (e.target.value) setNewTopicName("");
                  }}
                  className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                >
                  <option value="">None / enter new</option>
                  {subjectTopics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                {!selectedTopicId && (
                  <input
                    type="text"
                    value={newTopicName}
                    onChange={(e) => setNewTopicName(e.target.value)}
                    placeholder="Or new topic name"
                    className="mt-2 w-full h-10 px-3 text-sm bg-surface-primary border border-line-subtle rounded-md"
                  />
                )}
              </div>

              <div>
                <label htmlFor="video-semester" className="block text-sm font-medium mb-1.5">
                  Semester
                </label>
                <select
                  id="video-semester"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                >
                  <option value="">Unspecified</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      Semester {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="video-tags" className="block text-sm font-medium mb-1.5">
                  Tags
                </label>
                <input
                  id="video-tags"
                  type="text"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="paging, virtual memory, tlb"
                  className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                />
              </div>

              <div>
                <label htmlFor="video-captions" className="block text-sm font-medium mb-1.5">
                  Captions (.vtt or .srt)
                </label>
                <input
                  id="video-captions"
                  type="file"
                  accept=".vtt,.srt,text/vtt,text/plain"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    if (
                      f &&
                      (ALLOWED_CAPTION_MIME_TYPES.has(f.type) ||
                        f.name.toLowerCase().endsWith(".vtt") ||
                        f.name.toLowerCase().endsWith(".srt"))
                    ) {
                      setCaptionFile(f);
                    }
                  }}
                  className="w-full text-xs text-ink-secondary file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-line-strong file:bg-surface-secondary file:text-ink-primary file:text-xs file:cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Optional Recall Questions */}
          <div className="border-t border-line-subtle pt-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium">Recall questions</h2>
              <button
                type="button"
                onClick={() =>
                  setRecallQuestions((prev) => [
                    ...prev,
                    { question: "", answer: "", timestampSeconds: "" },
                  ])
                }
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 border border-line-strong rounded-md hover:bg-surface-secondary cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add question
              </button>
            </div>

            {recallQuestions.map((rq, index) => (
              <div
                key={index}
                className="p-3 border border-line-subtle rounded-md space-y-2.5 bg-surface-secondary"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-ink-muted">Question {index + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setRecallQuestions((prev) => prev.filter((_, i) => i !== index))
                    }
                    className="text-xs text-ink-muted hover:text-ink-primary cursor-pointer"
                    aria-label={`Remove question ${index + 1}`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  value={rq.question}
                  onChange={(e) =>
                    setRecallQuestions((prev) =>
                      prev.map((item, i) => (i === index ? { ...item, question: e.target.value } : item))
                    )
                  }
                  placeholder="Question"
                  className="w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                />
                <textarea
                  rows={2}
                  value={rq.answer}
                  onChange={(e) =>
                    setRecallQuestions((prev) =>
                      prev.map((item, i) => (i === index ? { ...item, answer: e.target.value } : item))
                    )
                  }
                  placeholder="Answer"
                  className="w-full p-2.5 text-sm bg-surface-primary border border-line-strong rounded-md"
                />
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={rq.timestampSeconds}
                  onChange={(e) =>
                    setRecallQuestions((prev) =>
                      prev.map((item, i) =>
                        i === index ? { ...item, timestampSeconds: e.target.value } : item
                      )
                    )
                  }
                  placeholder="Timestamp in seconds (optional)"
                  className="w-full h-9 px-3 text-xs bg-surface-primary border border-line-subtle rounded-md"
                />
              </div>
            ))}
          </div>

          {singleError && (
            <p role="alert" className="text-sm border-l-2 border-line-strong pl-3 py-1">
              {singleError}
            </p>
          )}

          {singleStatus === "uploading" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-ink-secondary">
                <span>Uploading</span>
                <span>{singleProgress}%</span>
              </div>
              <div className="w-full h-1.5 bg-surface-tertiary rounded overflow-hidden">
                <div
                  className="h-full bg-ink-primary transition-all"
                  style={{ width: `${singleProgress}%` }}
                />
              </div>
              <button
                type="button"
                onClick={handleCancelSingle}
                className="text-xs underline text-ink-secondary hover:text-ink-primary cursor-pointer"
              >
                Cancel upload
              </button>
            </div>
          )}

          {singleStatus === "done" ? (
            <div className="flex items-center justify-between border border-line-strong rounded-md p-4 bg-surface-secondary">
              <span className="text-sm font-medium inline-flex items-center gap-2">
                <Check className="w-4 h-4" />
                Published
              </span>
              <div className="flex items-center gap-3">
                <Link
                  href={`/watch/${singleVideoId}`}
                  className="text-sm underline font-medium"
                >
                  Open video
                </Link>
                <button
                  type="button"
                  onClick={resetSingleForm}
                  className="btn-primary px-4 py-2 text-xs font-medium rounded-md cursor-pointer"
                >
                  Upload another
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={singleStatus === "uploading" || !videoFile}
                onClick={handleSinglePublish}
                className="btn-primary h-11 px-6 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
              >
                {singleStatus === "error" || singleStatus === "cancelled"
                  ? "Retry upload"
                  : singleStatus === "uploading"
                  ? "Uploading..."
                  : "Publish video"}
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Bulk Upload */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="bulk-subject" className="block text-sm font-medium mb-1.5">
                Shared subject *
              </label>
              <select
                id="bulk-subject"
                value={bulkSubjectId}
                onChange={(e) => {
                  setBulkSubjectId(e.target.value);
                  if (e.target.value) setBulkNewSubjectName("");
                }}
                className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
              >
                <option value="">Enter new subject</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              {!bulkSubjectId && (
                <input
                  type="text"
                  value={bulkNewSubjectName}
                  onChange={(e) => setBulkNewSubjectName(e.target.value)}
                  placeholder="New subject name *"
                  aria-label="New shared subject name"
                  className="mt-2 w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                />
              )}
            </div>

            <div>
              <label htmlFor="bulk-semester" className="block text-sm font-medium mb-1.5">
                Shared semester
              </label>
              <select
                id="bulk-semester"
                value={bulkSemester}
                onChange={(e) => setBulkSemester(e.target.value)}
                className="w-full h-11 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
              >
                <option value="">Unspecified</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={n}>
                    Semester {n}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`border border-dashed rounded-md p-6 text-center ${
              dragActive ? "border-ink-primary bg-surface-secondary" : "border-line-strong"
            }`}
          >
            <input
              id="bulk-video-input"
              type="file"
              multiple
              accept="video/mp4,video/webm,video/quicktime"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files) void handleAddBulkFiles(e.target.files);
              }}
            />
            <label
              htmlFor="bulk-video-input"
              className="flex flex-col items-center gap-2 cursor-pointer"
            >
              <Upload className="w-6 h-6 text-ink-secondary" strokeWidth={1.6} />
              <span className="text-sm font-medium">Select or drop multiple videos</span>
            </label>
          </div>

          {bulkItems.length > 0 && (
            <div className="space-y-3">
              {bulkItems.map((item) => (
                <div
                  key={item.localId}
                  className="border border-line-subtle rounded-md p-4 space-y-3 bg-surface-secondary"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-ink-muted truncate">
                        {item.file.name} ·{" "}
                        {item.meta ? formatDuration(item.meta.durationSeconds) : "Invalid"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs font-medium capitalize">{item.status}</span>
                      {(item.status === "error" || item.status === "cancelled") && (
                        <button
                          type="button"
                          onClick={() => void uploadSingleBulkItem(item)}
                          className="p-1 text-ink-primary cursor-pointer"
                          aria-label="Retry file"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>
                      )}
                      {item.status === "uploading" && (
                        <button
                          type="button"
                          onClick={() => bulkHandlesRef.current.get(item.localId)?.abort()}
                          className="p-1 text-ink-secondary cursor-pointer"
                          aria-label="Cancel file upload"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                      {item.status !== "uploading" && (
                        <button
                          type="button"
                          onClick={() =>
                            setBulkItems((prev) => prev.filter((p) => p.localId !== item.localId))
                          }
                          className="p-1 text-ink-muted hover:text-ink-primary cursor-pointer"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {item.status !== "done" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={item.title}
                        disabled={item.status === "uploading"}
                        onChange={(e) =>
                          setBulkItems((prev) =>
                            prev.map((p) =>
                              p.localId === item.localId ? { ...p, title: e.target.value } : p
                            )
                          )
                        }
                        placeholder="Title *"
                        className="h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                      />
                      <input
                        type="text"
                        value={item.topicName}
                        disabled={item.status === "uploading"}
                        onChange={(e) =>
                          setBulkItems((prev) =>
                            prev.map((p) =>
                              p.localId === item.localId ? { ...p, topicName: e.target.value } : p
                            )
                          )
                        }
                        placeholder="Topic (optional)"
                        className="h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
                      />
                      <input
                        type="text"
                        value={item.recallQuestion}
                        disabled={item.status === "uploading"}
                        onChange={(e) =>
                          setBulkItems((prev) =>
                            prev.map((p) =>
                              p.localId === item.localId
                                ? { ...p, recallQuestion: e.target.value }
                                : p
                            )
                          )
                        }
                        placeholder="Recall question (optional)"
                        className="h-10 px-3 text-sm bg-surface-primary border border-line-subtle rounded-md"
                      />
                      <input
                        type="text"
                        value={item.recallAnswer}
                        disabled={item.status === "uploading"}
                        onChange={(e) =>
                          setBulkItems((prev) =>
                            prev.map((p) =>
                              p.localId === item.localId
                                ? { ...p, recallAnswer: e.target.value }
                                : p
                            )
                          )
                        }
                        placeholder="Recall answer (optional)"
                        className="h-10 px-3 text-sm bg-surface-primary border border-line-subtle rounded-md"
                      />
                    </div>
                  )}

                  {(item.status === "uploading" || item.status === "done") && (
                    <div className="w-full h-1.5 bg-surface-tertiary rounded overflow-hidden">
                      <div
                        className="h-full bg-ink-primary transition-all"
                        style={{ width: `${item.progress}%` }}
                      />
                    </div>
                  )}

                  {item.error && (
                    <p className="text-xs text-ink-primary border-l-2 border-line-strong pl-2">
                      {item.error}
                    </p>
                  )}
                </div>
              ))}

              <button
                type="button"
                disabled={bulkRunning || bulkItems.every((i) => i.status === "done")}
                onClick={handleUploadAllBulk}
                className="btn-primary h-11 px-6 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
              >
                {bulkRunning ? "Uploading queue..." : "Publish all"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
