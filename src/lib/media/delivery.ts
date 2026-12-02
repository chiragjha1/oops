import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { isR2Configured } from "@/lib/env";
import { signR2GetUrl } from "@/lib/storage/r2";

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

export function isR2ObjectKey(path: string): boolean {
  return (
    path.startsWith("videos/") ||
    path.startsWith("thumbnails/") ||
    path.startsWith("captions/")
  );
}

/**
 * Isolated media-delivery layer backed by Cloudflare R2 presigned URLs
 * (with graceful fallback to Supabase Storage for any legacy pre-R2 paths).
 */
export async function signMediaBundles(
  supabase: SupabaseClient<Database>,
  items: MediaPathInput[],
  ttlSeconds: number = DEFAULT_SIGNED_URL_TTL_SECONDS
): Promise<Map<string, SignedMediaBundle>> {
  const result = new Map<string, SignedMediaBundle>();
  if (items.length === 0) return result;

  const r2Enabled = isR2Configured();

  const legacyVideoPaths: string[] = [];
  const legacyThumbPaths: string[] = [];
  const legacyCaptionPaths: string[] = [];

  const r2SignTasks: Array<Promise<readonly [string, string]>> = [];

  const queueSign = (
    key: string,
    legacyBucketList: string[],
    mapTag: string
  ) => {
    if (r2Enabled && isR2ObjectKey(key)) {
      r2SignTasks.push(
        signR2GetUrl(key, ttlSeconds)
          .then((url) => [mapTag, url] as const)
          .catch(() => [mapTag, ""] as const)
      );
    } else {
      legacyBucketList.push(key);
    }
  };

  for (const item of items) {
    if (item.storagePath) {
      queueSign(item.storagePath, legacyVideoPaths, `v:${item.storagePath}`);
    }
    if (item.thumbnailPath) {
      queueSign(item.thumbnailPath, legacyThumbPaths, `t:${item.thumbnailPath}`);
    }
    if (item.captionPath) {
      queueSign(item.captionPath, legacyCaptionPaths, `c:${item.captionPath}`);
    }
  }

  const [r2Results, videoSigned, thumbSigned, captionSigned] = await Promise.all([
    Promise.all(r2SignTasks),
    legacyVideoPaths.length > 0
      ? supabase.storage.from("videos").createSignedUrls(legacyVideoPaths, ttlSeconds)
      : Promise.resolve({ data: [], error: null }),
    legacyThumbPaths.length > 0
      ? supabase.storage.from("thumbnails").createSignedUrls(legacyThumbPaths, ttlSeconds)
      : Promise.resolve({ data: [], error: null }),
    legacyCaptionPaths.length > 0
      ? supabase.storage.from("captions").createSignedUrls(legacyCaptionPaths, ttlSeconds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const r2Map = new Map<string, string>();
  for (const [tag, url] of r2Results) {
    if (url) r2Map.set(tag, url);
  }

  const legacyVideoMap = new Map<string, string>();
  for (const row of videoSigned.data ?? []) {
    if (row.path && row.signedUrl) legacyVideoMap.set(row.path, row.signedUrl);
  }

  const legacyThumbMap = new Map<string, string>();
  for (const row of thumbSigned.data ?? []) {
    if (row.path && row.signedUrl) legacyThumbMap.set(row.path, row.signedUrl);
  }

  const legacyCaptionMap = new Map<string, string>();
  for (const row of captionSigned.data ?? []) {
    if (row.path && row.signedUrl) legacyCaptionMap.set(row.path, row.signedUrl);
  }

  for (const item of items) {
    result.set(item.id, {
      videoUrl:
        r2Map.get(`v:${item.storagePath}`) ??
        legacyVideoMap.get(item.storagePath) ??
        null,
      thumbnailUrl: item.thumbnailPath
        ? r2Map.get(`t:${item.thumbnailPath}`) ??
          legacyThumbMap.get(item.thumbnailPath) ??
          null
        : null,
      captionUrl: item.captionPath
        ? r2Map.get(`c:${item.captionPath}`) ??
          legacyCaptionMap.get(item.captionPath) ??
          null
        : null,
    });
  }

  return result;
}
