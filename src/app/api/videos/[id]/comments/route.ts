import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface VideoCommentItem {
  id: string;
  videoId: string;
  userId: string;
  authorName: string;
  parentId: string | null;
  body: string;
  createdAt: string;
  canDelete: boolean;
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: videoId } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [{ data: profile }, { data: rows, error }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase
      .from("video_comments")
      .select(
        `
        id, video_id, user_id, parent_id, body, created_at,
        profiles!video_comments_user_id_fkey ( display_name )
      `
      )
      .eq("video_id", videoId)
      .order("created_at", { ascending: true })
      .limit(200),
  ]);

  if (error) {
    const message = error.message.includes("schema cache")
      ? "Run 0004_video_comments.sql in Supabase SQL Editor to enable comments."
      : error.message;
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const isAdmin = profile?.role === "admin";
  const comments: VideoCommentItem[] = (
    (rows ?? []) as unknown as Array<{
      id: string;
      video_id: string;
      user_id: string;
      parent_id: string | null;
      body: string;
      created_at: string;
      profiles: { display_name: string } | null;
    }>
  ).map((r) => ({
    id: r.id,
    videoId: r.video_id,
    userId: r.user_id,
    authorName: r.profiles?.display_name ?? "Student",
    parentId: r.parent_id,
    body: r.body,
    createdAt: r.created_at,
    canDelete: r.user_id === user.id || isAdmin,
  }));

  return NextResponse.json({ comments });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: videoId } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { body?: string; parentId?: string | null };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const text = body.body?.trim() ?? "";
  if (!text || text.length > 2000) {
    return NextResponse.json(
      { error: "Comment must be between 1 and 2000 characters." },
      { status: 400 }
    );
  }

  // Enforce video readability via user-scoped RLS before inserting
  const { data: accessibleVideo } = await supabase
    .from("videos")
    .select("id")
    .eq("id", videoId)
    .maybeSingle();

  if (!accessibleVideo) {
    return NextResponse.json({ error: "Video not found." }, { status: 404 });
  }

  let resolvedParentId = body.parentId?.trim() || null;
  if (resolvedParentId) {
    const { data: parent } = await supabase
      .from("video_comments")
      .select("id, parent_id, video_id")
      .eq("id", resolvedParentId)
      .maybeSingle();

    if (!parent || parent.video_id !== videoId) {
      return NextResponse.json({ error: "Parent comment not found." }, { status: 404 });
    }
    // Flatten replies to one level under the root comment for clean mobile readability
    if (parent.parent_id) {
      resolvedParentId = parent.parent_id;
    }
  }

  const writer = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;
  const { data: inserted, error } = await writer
    .from("video_comments")
    .insert({
      video_id: videoId,
      user_id: user.id,
      parent_id: resolvedParentId,
      body: text,
    })
    .select(
      `
      id, video_id, user_id, parent_id, body, created_at,
      profiles!video_comments_user_id_fkey ( display_name )
    `
    )
    .single();

  if (error || !inserted) {
    const rawMsg = error?.message || "Unable to post comment.";
    const message = rawMsg.includes("schema cache")
      ? "Run 0004_video_comments.sql in Supabase SQL Editor to enable comments."
      : rawMsg;
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const row = inserted as unknown as {
    id: string;
    video_id: string;
    user_id: string;
    parent_id: string | null;
    body: string;
    created_at: string;
    profiles: { display_name: string } | null;
  };

  const comment: VideoCommentItem = {
    id: row.id,
    videoId: row.video_id,
    userId: row.user_id,
    authorName: row.profiles?.display_name ?? "Student",
    parentId: row.parent_id,
    body: row.body,
    createdAt: row.created_at,
    canDelete: true,
  };

  return NextResponse.json({ comment });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: videoId } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const commentId = searchParams.get("commentId")?.trim();
  if (!commentId) {
    return NextResponse.json({ error: "Missing commentId" }, { status: 400 });
  }

  const { error } = await supabase
    .from("video_comments")
    .delete()
    .eq("id", commentId)
    .eq("video_id", videoId);

  if (error) {
    const message = error.message.includes("schema cache")
      ? "Run 0004_video_comments.sql in Supabase SQL Editor to enable comments."
      : error.message;
    return NextResponse.json({ error: message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
