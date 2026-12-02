import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchFeedVideos } from "@/lib/videos/queries";
import type { FeedMode } from "@/types/domain";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawMode = searchParams.get("mode");
  const mode: FeedMode =
    rawMode === "review" || rawMode === "new" ? rawMode : "for-you";

  const excludeParam = searchParams.get("exclude") ?? "";
  const excludeIds = excludeParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const rawLimit = Number(searchParams.get("limit") ?? "12");
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 30) : 12;
  const recycle = searchParams.get("recycle") === "1";

  const [{ data: profile }, { data: prefs }] = await Promise.all([
    supabase.from("profiles").select("semester").eq("id", user.id).maybeSingle(),
    supabase
      .from("user_preferences")
      .select("preferred_subject_ids, daily_new_limit")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const items = await fetchFeedVideos({
    supabase,
    userId: user.id,
    mode,
    preferredSubjectIds: prefs?.preferred_subject_ids ?? [],
    userSemester: profile?.semester ?? null,
    dailyNewLimit: prefs?.daily_new_limit ?? 10,
    excludeIds,
    limit,
    recycle,
  });

  return NextResponse.json({ items });
}
