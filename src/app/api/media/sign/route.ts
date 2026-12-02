import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signMediaBundles } from "@/lib/media/delivery";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { videoIds?: string[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const videoIds = (body.videoIds ?? []).filter(Boolean).slice(0, 25);
  if (videoIds.length === 0) {
    return NextResponse.json({ urls: {} });
  }

  const { data: videos, error } = await supabase
    .from("videos")
    .select("id, storage_path, thumbnail_path, caption_path")
    .in("id", videoIds);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const signed = await signMediaBundles(
    supabase,
    (videos ?? []).map((v) => ({
      id: v.id,
      storagePath: v.storage_path,
      thumbnailPath: v.thumbnail_path,
      captionPath: v.caption_path,
    }))
  );

  const urls: Record<string, { videoUrl: string | null; thumbnailUrl: string | null; captionUrl: string | null }> = {};
  for (const [id, bundle] of signed.entries()) {
    urls[id] = bundle;
  }

  return NextResponse.json({ urls });
}
