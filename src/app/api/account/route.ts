import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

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
    const videoPaths = videos.map((v) => v.storage_path).filter(Boolean);
    const thumbPaths = videos.map((v) => v.thumbnail_path).filter((p): p is string => Boolean(p));
    const captionPaths = videos.map((v) => v.caption_path).filter((p): p is string => Boolean(p));

    await Promise.all([
      videoPaths.length > 0 ? admin.storage.from("videos").remove(videoPaths) : Promise.resolve(),
      thumbPaths.length > 0 ? admin.storage.from("thumbnails").remove(thumbPaths) : Promise.resolve(),
      captionPaths.length > 0 ? admin.storage.from("captions").remove(captionPaths) : Promise.resolve(),
    ]);
  }

  await supabase.auth.signOut();

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
