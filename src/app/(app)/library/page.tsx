import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { signMediaBundles } from "@/lib/media/delivery";
import { AppShell } from "@/components/nav/app-shell";
import {
  LibraryClient,
  type LibraryReviewEventItem,
  type LibraryVideoSummary,
} from "@/components/library/library-client";

interface JoinedVideo {
  id: string;
  title: string;
  description: string | null;
  subject_id: string;
  topic_id: string | null;
  semester: number | null;
  tags: string[];
  storage_path: string;
  thumbnail_path: string | null;
  duration_seconds: number | null;
  publication_state: string;
  processing_state: string;
  subjects: { name: string } | null;
  topics: { name: string } | null;
  profiles: { display_name: string } | null;
}

const VIDEO_SELECT = `
  id, title, description, subject_id, topic_id, semester, tags,
  storage_path, thumbnail_path, duration_seconds, publication_state, processing_state,
  subjects ( name ),
  topics ( name ),
  profiles!videos_uploader_id_fkey ( display_name )
`;

export default async function LibraryPage() {
  const user = await getAuthenticatedUserContext();
  const supabase = await createClient();
  const nowIso = new Date().toISOString();

  const [
    { data: subjects },
    { data: topics },
    { data: bookmarkRows },
    { data: progressRows },
    { data: upcomingRows },
    { data: reviewEventRows },
    { data: uploadRows },
  ] = await Promise.all([
    supabase.from("subjects").select("*").order("name", { ascending: true }),
    supabase.from("topics").select("*").order("name", { ascending: true }),
    supabase
      .from("bookmarks")
      .select(`created_at, videos (${VIDEO_SELECT})`)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(60),
    supabase
      .from("watch_progress")
      .select(`position_seconds, completed, last_watched_at, videos (${VIDEO_SELECT})`)
      .eq("user_id", user.id)
      .order("last_watched_at", { ascending: false })
      .limit(60),
    supabase
      .from("user_learning_state")
      .select(`due, videos (${VIDEO_SELECT})`)
      .eq("user_id", user.id)
      .is("recall_question_id", null)
      .gt("due", nowIso)
      .order("due", { ascending: true })
      .limit(60),
    supabase
      .from("review_events")
      .select(`id, video_id, rating, reviewed_at, videos (title, subject_id, topic_id, subjects (name))`)
      .eq("user_id", user.id)
      .order("reviewed_at", { ascending: false })
      .limit(60),
    supabase
      .from("videos")
      .select(VIDEO_SELECT)
      .eq("uploader_id", user.id)
      .order("created_at", { ascending: false })
      .limit(60),
  ]);

  // Collect unique videos to batch-sign thumbnails in one request
  const allRawVideos = new Map<string, JoinedVideo>();
  const addVideo = (v: JoinedVideo | null | undefined) => {
    if (v && v.id) allRawVideos.set(v.id, v);
  };

  for (const b of (bookmarkRows ?? []) as unknown as Array<{ videos: JoinedVideo | null }>) {
    addVideo(b.videos);
  }
  for (const p of (progressRows ?? []) as unknown as Array<{ videos: JoinedVideo | null }>) {
    addVideo(p.videos);
  }
  for (const u of (upcomingRows ?? []) as unknown as Array<{ videos: JoinedVideo | null }>) {
    addVideo(u.videos);
  }
  for (const up of (uploadRows ?? []) as unknown as JoinedVideo[]) {
    addVideo(up);
  }

  const signed = await signMediaBundles(
    supabase,
    Array.from(allRawVideos.values()).map((v) => ({
      id: v.id,
      storagePath: v.storage_path,
      thumbnailPath: v.thumbnail_path,
      captionPath: null,
    }))
  );

  const toSummary = (
    v: JoinedVideo,
    extra?: Partial<LibraryVideoSummary>
  ): LibraryVideoSummary => ({
    id: v.id,
    title: v.title,
    description: v.description,
    subjectId: v.subject_id,
    subjectName: v.subjects?.name ?? "Subject",
    topicId: v.topic_id,
    topicName: v.topics?.name ?? null,
    semester: v.semester,
    tags: v.tags ?? [],
    uploaderName: v.profiles?.display_name ?? "Student",
    durationSeconds: v.duration_seconds,
    thumbnailUrl: signed.get(v.id)?.thumbnailUrl ?? null,
    publicationState: v.publication_state,
    processingState: v.processing_state,
    ...extra,
  });

  const initialSaved: LibraryVideoSummary[] = [];
  for (const b of (bookmarkRows ?? []) as unknown as Array<{ videos: JoinedVideo | null }>) {
    if (b.videos) initialSaved.push(toSummary(b.videos));
  }

  const initialContinue: LibraryVideoSummary[] = [];
  const initialWatched: LibraryVideoSummary[] = [];
  for (const p of (progressRows ?? []) as unknown as Array<{
    position_seconds: number;
    completed: boolean;
    last_watched_at: string;
    videos: JoinedVideo | null;
  }>) {
    if (!p.videos) continue;
    const summary = toSummary(p.videos, {
      positionSeconds: p.position_seconds,
      lastWatchedAt: p.last_watched_at,
    });
    initialWatched.push(summary);
    if (!p.completed && p.position_seconds > 2) {
      initialContinue.push(summary);
    }
  }

  const initialUpcoming: LibraryVideoSummary[] = [];
  for (const u of (upcomingRows ?? []) as unknown as Array<{
    due: string;
    videos: JoinedVideo | null;
  }>) {
    if (u.videos) initialUpcoming.push(toSummary(u.videos, { due: u.due }));
  }

  const initialUploads = ((uploadRows ?? []) as unknown as JoinedVideo[]).map((v) =>
    toSummary(v)
  );

  const initialHistory: LibraryReviewEventItem[] = (
    (reviewEventRows ?? []) as unknown as Array<{
      id: string;
      video_id: string;
      rating: number;
      reviewed_at: string;
      videos: {
        title: string;
        subject_id: string;
        topic_id: string | null;
        subjects: { name: string } | null;
      } | null;
    }>
  ).map((ev) => ({
    id: ev.id,
    videoId: ev.video_id,
    videoTitle: ev.videos?.title ?? "Video",
    subjectId: ev.videos?.subject_id ?? "",
    subjectName: ev.videos?.subjects?.name ?? "Subject",
    topicId: ev.videos?.topic_id ?? null,
    rating: ev.rating,
    reviewedAt: ev.reviewed_at,
  }));

  return (
    <AppShell>
      <LibraryClient
        userId={user.id}
        subjects={subjects ?? []}
        topics={topics ?? []}
        initialSaved={initialSaved}
        initialContinue={initialContinue}
        initialWatched={initialWatched}
        initialUpcoming={initialUpcoming}
        initialHistory={initialHistory}
        initialUploads={initialUploads}
      />
    </AppShell>
  );
}
