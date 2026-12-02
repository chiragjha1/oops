import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { signMediaBundles } from "@/lib/media/delivery";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const subjectId = searchParams.get("subjectId")?.trim() || null;
  const topicId = searchParams.get("topicId")?.trim() || null;
  const semesterRaw = searchParams.get("semester")?.trim() || null;
  const tag = searchParams.get("tag")?.trim().toLowerCase() || null;
  const cursor = searchParams.get("cursor")?.trim() || null;
  const limit = 24;

  let query = supabase
    .from("videos")
    .select(
      `
      id, title, subject_id, topic_id, semester, tags, uploader_id,
      storage_path, thumbnail_path, duration_seconds, created_at,
      subjects ( name ),
      topics ( name ),
      profiles!videos_uploader_id_fkey ( display_name )
    `
    )
    .eq("publication_state", "published")
    .eq("processing_state", "ready")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (subjectId) query = query.eq("subject_id", subjectId);
  if (topicId) query = query.eq("topic_id", topicId);
  if (semesterRaw) {
    const sem = Number(semesterRaw);
    if (Number.isFinite(sem)) query = query.eq("semester", sem);
  }
  if (tag) query = query.contains("tags", [tag]);
  if (cursor) query = query.lt("created_at", cursor);

  if (q) {
    // Match title, description, tags, or uploader display_name cleanly
    const escaped = q.replace(/[%_]/g, "");
    const { data: matchingUploaders } = await supabase
      .from("profiles")
      .select("id")
      .ilike("display_name", `%${escaped}%`)
      .limit(20);

    const uploaderIds = (matchingUploaders ?? []).map((u) => u.id);
    const orClauses = [
      `title.ilike.%${escaped}%`,
      `description.ilike.%${escaped}%`,
      `tags.cs.{${escaped.toLowerCase()}}`,
    ];
    if (uploaderIds.length > 0) {
      orClauses.push(`uploader_id.in.(${uploaderIds.join(",")})`);
    }
    query = query.or(orClauses.join(","));
  }

  const { data: rows, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const list = (rows ?? []) as unknown as Array<{
    id: string;
    title: string;
    subject_id: string;
    topic_id: string | null;
    semester: number | null;
    tags: string[];
    uploader_id: string;
    storage_path: string;
    thumbnail_path: string | null;
    duration_seconds: number | null;
    created_at: string;
    subjects: { name: string } | null;
    topics: { name: string } | null;
    profiles: { display_name: string } | null;
  }>;

  const signed = await signMediaBundles(
    supabase,
    list.map((v) => ({
      id: v.id,
      storagePath: v.storage_path,
      thumbnailPath: v.thumbnail_path,
      captionPath: null,
    }))
  );

  const items = list.map((v) => ({
    id: v.id,
    title: v.title,
    subjectId: v.subject_id,
    subjectName: v.subjects?.name ?? "Subject",
    topicId: v.topic_id,
    topicName: v.topics?.name ?? null,
    semester: v.semester,
    tags: v.tags ?? [],
    uploaderName: v.profiles?.display_name ?? "Student",
    durationSeconds: v.duration_seconds,
    thumbnailUrl: signed.get(v.id)?.thumbnailUrl ?? null,
    createdAt: v.created_at,
  }));

  const nextCursor = items.length === limit ? items[items.length - 1]?.createdAt ?? null : null;

  return NextResponse.json({ items, nextCursor });
}
