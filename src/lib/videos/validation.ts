export const ALLOWED_VIDEO_MIME_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const ALLOWED_CAPTION_MIME_TYPES = new Set([
  "text/vtt",
  "text/plain",
  "application/x-subrip",
]);

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function sanitizeTags(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(",")) {
    const cleaned = part.trim().toLowerCase().replace(/\s+/g, " ");
    if (cleaned && !seen.has(cleaned) && tags.length < 12) {
      seen.add(cleaned);
      tags.push(cleaned);
    }
  }
  return tags;
}

export function validateVideoFileBasics(params: {
  mimeType: string;
  sizeBytes: number;
  maxSizeBytes: number;
}): { valid: boolean; reason?: string } {
  if (!ALLOWED_VIDEO_MIME_TYPES.has(params.mimeType)) {
    return {
      valid: false,
      reason: "Unsupported video format. Use MP4 (H.264/AAC), WebM, or QuickTime.",
    };
  }
  if (params.sizeBytes <= 0) {
    return { valid: false, reason: "Selected video file is empty." };
  }
  if (params.sizeBytes > params.maxSizeBytes) {
    const maxMb = Math.round(params.maxSizeBytes / (1024 * 1024));
    return {
      valid: false,
      reason: `Video exceeds the ${maxMb} MB upload limit.`,
    };
  }
  return { valid: true };
}

/**
 * Inspects file header magic bytes to confirm actual container type rather than relying on file extension.
 */
export async function verifyVideoMagicBytes(file: Blob): Promise<{ valid: boolean; detected?: string }> {
  const slice = file.slice(0, 32);
  const buffer = await slice.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (bytes.length < 12) {
    return { valid: false };
  }

  // ISO Base Media File Format (MP4 / QuickTime MOV): bytes 4..7 == 'ftyp'
  const boxType = String.fromCharCode(
    bytes[4] ?? 0,
    bytes[5] ?? 0,
    bytes[6] ?? 0,
    bytes[7] ?? 0
  );
  if (boxType === "ftyp" || boxType === "moov" || boxType === "mdat" || boxType === "wide") {
    return { valid: true, detected: "mp4/mov" };
  }

  // EBML header for WebM / Matroska: 0x1A 0x45 0xDF 0xA3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { valid: true, detected: "webm" };
  }

  return { valid: false };
}

export function convertSrtToVtt(srtText: string): string {
  const normalized = srtText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const body = normalized.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
  return `WEBVTT\n\n${body}`;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}
