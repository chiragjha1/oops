import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

const DEFAULT_SIGNED_URL_TTL_SECONDS = 3600;

export interface SignedMediaBundle {
  videoUrl: string | null;
  thumbnailUrl: string | null;
  captionUrl: string | null;
}

export interface MediaPathInput {
  id: string;
  storagePath: string;
  thumbnailPath: string | null;
  captionPath: string | null;
}

/**
 * Isolated media-delivery layer over private Supabase Storage buckets.
 * Can be replaced with CDN/HLS signing later without touching UI or domain layers.
 */
export async function signMediaBundles(
  supabase: SupabaseClient<Database>,
  items: MediaPathInput[],
  ttlSeconds: number = DEFAULT_SIGNED_URL_TTL_SECONDS
): Promise<Map<string, SignedMediaBundle>> {
  const result = new Map<string, SignedMediaBundle>();
  if (items.length === 0) return result;

  const videoPaths = items.map((i) => i.storagePath).filter(Boolean);
  const thumbPaths = items.map((i) => i.thumbnailPath).filter((p): p is string => Boolean(p));
  const captionPaths = items.map((i) => i.captionPath).filter((p): p is string => Boolean(p));

  const [videoSigned, thumbSigned, captionSigned] = await Promise.all([
    videoPaths.length > 0
      ? supabase.storage.from("videos").createSignedUrls(videoPaths, ttlSeconds)
      : Promise.resolve({ data: [], error: null }),
    thumbPaths.length > 0
      ? supabase.storage.from("thumbnails").createSignedUrls(thumbPaths, ttlSeconds)
      : Promise.resolve({ data: [], error: null }),
    captionPaths.length > 0
      ? supabase.storage.from("captions").createSignedUrls(captionPaths, ttlSeconds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const videoMap = new Map<string, string>();
  for (const row of videoSigned.data ?? []) {
    if (row.path && row.signedUrl) videoMap.set(row.path, row.signedUrl);
  }

  const thumbMap = new Map<string, string>();
  for (const row of thumbSigned.data ?? []) {
    if (row.path && row.signedUrl) thumbMap.set(row.path, row.signedUrl);
  }

  const captionMap = new Map<string, string>();
  for (const row of captionSigned.data ?? []) {
    if (row.path && row.signedUrl) captionMap.set(row.path, row.signedUrl);
  }

  for (const item of items) {
    result.set(item.id, {
      videoUrl: videoMap.get(item.storagePath) ?? null,
      thumbnailUrl: item.thumbnailPath ? thumbMap.get(item.thumbnailPath) ?? null : null,
      captionUrl: item.captionPath ? captionMap.get(item.captionPath) ?? null : null,
    });
  }

  return result;
}
