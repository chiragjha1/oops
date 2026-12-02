import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isR2Configured } from "@/lib/env";
import { isR2ObjectKey } from "@/lib/media/delivery";
import { deleteR2Objects } from "@/lib/storage/r2";

export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return NextResponse.json(
      { error: "Account deletion requires server configuration." },
      { status: 503 }
    );
  }

  const admin = createAdminClient();

  // Remove any uploaded media files owned by the user
  const { data: videos } = await admin
    .from("videos")
    .select("storage_path, thumbnail_path, caption_path")
    .eq("uploader_id", user.id);

  if (videos && videos.length > 0) {
    const allPaths = videos.flatMap((v) =>
      [v.storage_path, v.thumbnail_path, v.caption_path].filter((p): p is string => Boolean(p))
    );
    const r2Keys = allPaths.filter(isR2ObjectKey);

    const legacyVideos = videos
      .map((v) => v.storage_path)
      .filter((p): p is string => Boolean(p))
      .filter((p) => !isR2ObjectKey(p));
    const legacyThumbs = videos
      .map((v) => v.thumbnail_path)
      .filter((p): p is string => Boolean(p))
      .filter((p) => !isR2ObjectKey(p));
    const legacyCaptions = videos
      .map((v) => v.caption_path)
      .filter((p): p is string => Boolean(p))
      .filter((p) => !isR2ObjectKey(p));

    await Promise.all([
      r2Keys.length > 0 && isR2Configured() ? deleteR2Objects(r2Keys) : Promise.resolve(),
      legacyVideos.length > 0 ? admin.storage.from("videos").remove(legacyVideos) : Promise.resolve(),
      legacyThumbs.length > 0 ? admin.storage.from("thumbnails").remove(legacyThumbs) : Promise.resolve(),
      legacyCaptions.length > 0 ? admin.storage.from("captions").remove(legacyCaptions) : Promise.resolve(),
    ]);
  }

  await supabase.auth.signOut();

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
