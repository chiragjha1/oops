import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isR2Configured } from "@/lib/env";
import { isR2ObjectKey } from "@/lib/media/delivery";
import { deleteR2Objects } from "@/lib/storage/r2";
import { sanitizeTags } from "@/lib/videos/validation";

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

  const { data: existing } = await supabase
    .from("videos")
    .select("id, uploader_id, content_version")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  }

  if (existing.uploader_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: {
    title?: string;
    description?: string | null;
    subjectId?: string;
    topicId?: string | null;
    semester?: number | null;
    tags?: string[] | string;
    recallQuestions?: Array<{
      question: string;
      answer: string;
      timestampSeconds?: number | null;
    }>;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const title = body.title?.trim();
  if (!title) {
    return NextResponse.json({ error: "Title is required" }, { status: 400 });
  }

  const normalizedTags = Array.isArray(body.tags)
    ? body.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12)
    : typeof body.tags === "string"
    ? sanitizeTags(body.tags)
    : undefined;

  const { error: updateError } = await supabase
    .from("videos")
    .update({
      title,
      description: body.description?.trim() || null,
      ...(body.subjectId ? { subject_id: body.subjectId } : {}),
      topic_id: body.topicId ?? null,
      semester: body.semester ?? null,
      ...(normalizedTags ? { tags: normalizedTags } : {}),
      content_version: existing.content_version + 1,
    })
    .eq("id", id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  if (Array.isArray(body.recallQuestions)) {
    await supabase.from("recall_questions").delete().eq("video_id", id);
    const cleaned = body.recallQuestions
      .map((q, index) => ({
        video_id: id,
        question: q.question.trim(),
        answer: q.answer.trim(),
        timestamp_seconds:
          q.timestampSeconds !== undefined && q.timestampSeconds !== null && q.timestampSeconds >= 0
            ? q.timestampSeconds
            : null,
        display_order: index,
      }))
      .filter((q) => q.question.length > 0 && q.answer.length > 0);

    if (cleaned.length > 0) {
      await supabase.from("recall_questions").insert(cleaned);
    }
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(
  _request: NextRequest,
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

  const [{ data: profile }, { data: video }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase
      .from("videos")
      .select("id, uploader_id, storage_path, thumbnail_path, caption_path")
      .eq("id", id)
      .maybeSingle(),
  ]);

  if (!video) {
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  }

  const isOwner = video.uploader_id === user.id;
  const isAdmin = profile?.role === "admin";
  if (!isOwner && !isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Clean up R2 objects (and any legacy Supabase Storage paths)
  const r2Keys: string[] = [];
  const legacyTasks: Array<Promise<unknown>> = [];
  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;

  if (video.storage_path) {
    if (isR2ObjectKey(video.storage_path)) r2Keys.push(video.storage_path);
    else legacyTasks.push(admin.storage.from("videos").remove([video.storage_path]));
  }
  if (video.thumbnail_path) {
    if (isR2ObjectKey(video.thumbnail_path)) r2Keys.push(video.thumbnail_path);
    else legacyTasks.push(admin.storage.from("thumbnails").remove([video.thumbnail_path]));
  }
  if (video.caption_path) {
    if (isR2ObjectKey(video.caption_path)) r2Keys.push(video.caption_path);
    else legacyTasks.push(admin.storage.from("captions").remove([video.caption_path]));
  }

  await Promise.all([
    r2Keys.length > 0 && isR2Configured() ? deleteR2Objects(r2Keys) : Promise.resolve(),
    ...legacyTasks,
  ]);

  const { error: deleteError } = await supabase.from("videos").delete().eq("id", id);
  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
