import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    videoId?: string;
    positionSeconds?: number;
    watchedSecondsDelta?: number;
    completed?: boolean;
  };

  try {
    const text = await request.text();
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const videoId = body.videoId?.trim();
  const positionSeconds = Math.max(0, Number(body.positionSeconds ?? 0));
  const delta = Math.max(0, Number(body.watchedSecondsDelta ?? 0));
  const completedFlag = Boolean(body.completed);

  if (!videoId || !Number.isFinite(positionSeconds) || !Number.isFinite(delta)) {
    return NextResponse.json({ error: "Invalid watch progress parameters" }, { status: 400 });
  }

  const { data: existing } = await supabase
    .from("watch_progress")
    .select("watched_seconds, completed")
    .eq("user_id", user.id)
    .eq("video_id", videoId)
    .maybeSingle();

  const nextWatchedSeconds = (existing?.watched_seconds ?? 0) + Math.min(delta, 3600);
  const nextCompleted = Boolean(existing?.completed) || completedFlag;

  const { error } = await supabase.from("watch_progress").upsert(
    {
      user_id: user.id,
      video_id: videoId,
      position_seconds: positionSeconds,
      watched_seconds: nextWatchedSeconds,
      completed: nextCompleted,
      last_watched_at: new Date().toISOString(),
    },
    { onConflict: "user_id,video_id" }
  );

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
