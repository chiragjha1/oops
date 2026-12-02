import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: { action?: "dismiss" | "remove" | "delete_permanently" };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const action = body.action;
  if (!action || !["dismiss", "remove", "delete_permanently"].includes(action)) {
    return NextResponse.json({ error: "Invalid moderation action" }, { status: 400 });
  }

  const { data: report } = await supabase
    .from("reports")
    .select("id, video_id")
    .eq("id", id)
    .maybeSingle();

  if (!report) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  const nowIso = new Date().toISOString();

  if (action === "dismiss") {
    const { error } = await supabase
      .from("reports")
      .update({
        resolution_state: "dismissed",
        resolved_by: user.id,
        resolved_at: nowIso,
      })
      .eq("id", id);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  if (action === "remove") {
    const { error: videoErr } = await supabase
      .from("videos")
      .update({ publication_state: "removed" })
      .eq("id", report.video_id);
    if (videoErr) return NextResponse.json({ error: videoErr.message }, { status: 500 });

    await supabase
      .from("reports")
      .update({
        resolution_state: "removed",
        resolved_by: user.id,
        resolved_at: nowIso,
      })
      .eq("video_id", report.video_id)
      .eq("resolution_state", "open");

    return NextResponse.json({ ok: true });
  }

  // delete_permanently: clean up storage files and delete video row
  const { data: video } = await supabase
    .from("videos")
    .select("id, storage_path, thumbnail_path, caption_path")
    .eq("id", report.video_id)
    .maybeSingle();

  if (video) {
    const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;
    await Promise.all([
      video.storage_path ? admin.storage.from("videos").remove([video.storage_path]) : Promise.resolve(),
      video.thumbnail_path
        ? admin.storage.from("thumbnails").remove([video.thumbnail_path])
        : Promise.resolve(),
      video.caption_path
        ? admin.storage.from("captions").remove([video.caption_path])
        : Promise.resolve(),
    ]);
    await supabase.from("videos").delete().eq("id", video.id);
  }

  return NextResponse.json({ ok: true });
}
