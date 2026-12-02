import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { FeedMode, FeedVideoItem, RecallQuestionItem } from "@/types/domain";
import { signMediaBundles } from "@/lib/media/delivery";
import { selectFeedCandidates, type RecommenderCandidate } from "@/lib/learning/recommender";

interface RawVideoJoined {
  id: string;
  uploader_id: string;
  title: string;
  description: string | null;
  subject_id: string;
  topic_id: string | null;
  semester: number | null;
  tags: string[];
  storage_path: string;
  thumbnail_path: string | null;
  caption_path: string | null;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  content_version: number;
  created_at: string;
  subjects: { name: string } | null;
  topics: { name: string } | null;
  profiles: { display_name: string } | null;
}

export async function hydrateFeedVideos(
  supabase: SupabaseClient<Database>,
  userId: string,
  rawVideos: RawVideoJoined[],
  now: Date = new Date()
): Promise<FeedVideoItem[]> {
  if (rawVideos.length === 0) return [];
  const videoIds = rawVideos.map((v) => v.id);

  const [
    { data: recallRows },
    { data: progressRows },
    { data: bookmarkRows },
    { data: learningRows },
    signedMap,
  ] = await Promise.all([
    supabase
      .from("recall_questions")
      .select("*")
      .in("video_id", videoIds)
      .order("display_order", { ascending: true }),
    supabase
      .from("watch_progress")
      .select("*")
      .eq("user_id", userId)
      .in("video_id", videoIds),
    supabase
      .from("bookmarks")
      .select("video_id")
      .eq("user_id", userId)
      .in("video_id", videoIds),
    supabase
      .from("user_learning_state")
      .select("*")
      .eq("user_id", userId)
      .is("recall_question_id", null)
      .in("video_id", videoIds),
    signMediaBundles(
      supabase,
      rawVideos.map((v) => ({
        id: v.id,
        storagePath: v.storage_path,
        thumbnailPath: v.thumbnail_path,
        captionPath: v.caption_path,
      }))
    ),
  ]);

  const recallByVideo = new Map<string, RecallQuestionItem[]>();
  for (const q of recallRows ?? []) {
    const list = recallByVideo.get(q.video_id) ?? [];
    list.push({
      id: q.id,
      videoId: q.video_id,
      question: q.question,
      answer: q.answer,
      timestampSeconds: q.timestamp_seconds,
      displayOrder: q.display_order,
    });
    recallByVideo.set(q.video_id, list);
  }

  const progressByVideo = new Map(
    (progressRows ?? []).map((p) => [p.video_id, p])
  );
  const bookmarkSet = new Set((bookmarkRows ?? []).map((b) => b.video_id));
  const learningByVideo = new Map(
    (learningRows ?? []).map((l) => [l.video_id, l])
  );

  const nowMs = now.getTime();

  return rawVideos.map((v) => {
    const media = signedMap.get(v.id);
    const wp = progressByVideo.get(v.id);
    const ls = learningByVideo.get(v.id);
    const isDueReview = ls ? new Date(ls.due).getTime() <= nowMs : false;

    return {
      id: v.id,
      title: v.title,
      description: v.description,
      subjectId: v.subject_id,
      subjectName: v.subjects?.name ?? "Subject",
      topicId: v.topic_id,
      topicName: v.topics?.name ?? null,
      semester: v.semester,
      tags: v.tags ?? [],
      uploaderId: v.uploader_id,
      uploaderName: v.profiles?.display_name ?? "Student",
      storagePath: v.storage_path,
      thumbnailPath: v.thumbnail_path,
      captionPath: v.caption_path,
      videoUrl: media?.videoUrl ?? null,
      thumbnailUrl: media?.thumbnailUrl ?? null,
      captionUrl: media?.captionUrl ?? null,
      durationSeconds: v.duration_seconds,
      width: v.width,
      height: v.height,
      contentVersion: v.content_version,
      createdAt: v.created_at,
      bookmarked: bookmarkSet.has(v.id),
      recallQuestions: recallByVideo.get(v.id) ?? [],
      watchProgress: wp
        ? {
            positionSeconds: wp.position_seconds,
            watchedSeconds: wp.watched_seconds,
            completed: wp.completed,
            lastWatchedAt: wp.last_watched_at,
          }
        : null,
      learningState: ls
        ? {
            state: ls.state,
            scheduleStatus: ls.schedule_status,
            due: ls.due,
            reps: ls.reps,
            lapses: ls.lapses,
            lastReview: ls.last_review,
          }
        : null,
      isDueReview,
    };
  });
}

export async function fetchFeedVideos(params: {
  supabase: SupabaseClient<Database>;
  userId: string;
  mode: FeedMode;
  preferredSubjectIds: string[];
  userSemester: number | null;
  dailyNewLimit: number;
  excludeIds?: string[];
  limit?: number;
  recycle?: boolean;
}): Promise<FeedVideoItem[]> {
  const now = new Date();
  const todayUtcStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  ).toISOString();

  const limit = params.limit ?? 12;

  const [
    { data: candidateVideos },
    { data: learningStates },
    { data: watchProgressRows },
    { count: newTodayCount },
  ] = await Promise.all([
    params.supabase
      .from("videos")
      .select(
        `
        id, uploader_id, title, description, subject_id, topic_id, semester, tags,
        storage_path, thumbnail_path, caption_path, duration_seconds, width, height,
        content_version, created_at,
        subjects ( name ),
        topics ( name ),
        profiles!videos_uploader_id_fkey ( display_name )
      `
      )
      .eq("publication_state", "published")
      .eq("processing_state", "ready")
      .order("created_at", { ascending: false })
      .limit(120),
    params.supabase
      .from("user_learning_state")
      .select("*")
      .eq("user_id", params.userId)
      .is("recall_question_id", null),
    params.supabase
      .from("watch_progress")
      .select("*")
      .eq("user_id", params.userId),
    params.supabase
      .from("user_learning_state")
      .select("id", { count: "exact", head: true })
      .eq("user_id", params.userId)
      .is("recall_question_id", null)
      .gte("created_at", todayUtcStart),
  ]);

  const rawList = (candidateVideos ?? []) as unknown as RawVideoJoined[];
  if (rawList.length === 0) return [];

  const learningByVideo = new Map(
    (learningStates ?? []).map((ls) => [ls.video_id, ls])
  );
  const progressByVideo = new Map(
    (watchProgressRows ?? []).map((wp) => [wp.video_id, wp])
  );

  interface WrappedCandidate extends RecommenderCandidate {
    raw: RawVideoJoined;
  }

  const wrapped: WrappedCandidate[] = rawList.map((raw) => {
    const ls = learningByVideo.get(raw.id);
    const wp = progressByVideo.get(raw.id);
    return {
      videoId: raw.id,
      subjectId: raw.subject_id,
      semester: raw.semester,
      createdAt: raw.created_at,
      learningState: ls
        ? {
            state: ls.state,
            due: ls.due,
            stability: ls.stability,
            difficulty: ls.difficulty,
            scheduledDays: ls.scheduled_days,
            reps: ls.reps,
            lapses: ls.lapses,
            lastReview: ls.last_review,
          }
        : null,
      watchProgress: wp
        ? {
            positionSeconds: wp.position_seconds,
            watchedSeconds: wp.watched_seconds,
            completed: wp.completed,
            lastWatchedAt: wp.last_watched_at,
          }
        : null,
      raw,
    };
  });

  const selected = selectFeedCandidates(wrapped, {
    mode: params.mode,
    now,
    preferredSubjectIds: params.preferredSubjectIds,
    userSemester: params.userSemester,
    dailyNewLimit: params.dailyNewLimit,
    newConceptsStartedToday: newTodayCount ?? 0,
    excludeVideoIds: new Set(params.excludeIds ?? []),
    limit,
    recycle: params.recycle,
  });

  return hydrateFeedVideos(
    params.supabase,
    params.userId,
    selected.map((s) => s.raw),
    now
  );
}

export async function fetchSingleVideo(
  supabase: SupabaseClient<Database>,
  userId: string,
  videoId: string
): Promise<FeedVideoItem | null> {
  const { data } = await supabase
    .from("videos")
    .select(
      `
      id, uploader_id, title, description, subject_id, topic_id, semester, tags,
      storage_path, thumbnail_path, caption_path, duration_seconds, width, height,
      content_version, created_at,
      subjects ( name ),
      topics ( name ),
      profiles!videos_uploader_id_fkey ( display_name )
    `
    )
    .eq("id", videoId)
    .maybeSingle();

  if (!data) return null;
  const hydrated = await hydrateFeedVideos(
    supabase,
    userId,
    [data as unknown as RawVideoJoined]
  );
  return hydrated[0] ?? null;
}
