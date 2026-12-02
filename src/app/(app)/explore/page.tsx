import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { signMediaBundles } from "@/lib/media/delivery";
import { AppShell } from "@/components/nav/app-shell";
import { ExploreClient, type ExploreVideoItem } from "@/components/explore/explore-client";

export default async function ExplorePage() {
  const user = await getAuthenticatedUserContext();
  const supabase = await createClient();

  const [{ data: subjects }, { data: topics }, { data: rawVideos }] = await Promise.all([
    supabase.from("subjects").select("*").order("name", { ascending: true }),
    supabase.from("topics").select("*").order("name", { ascending: true }),
    supabase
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
      .limit(24),
  ]);

  const list = (rawVideos ?? []) as unknown as Array<{
    id: string;
    title: string;
    subject_id: string;
    topic_id: string | null;
    semester: number | null;
    tags: string[];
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

  const initialItems: ExploreVideoItem[] = list.map((v) => ({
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

  const initialCursor =
    initialItems.length === 24 ? initialItems[initialItems.length - 1]?.createdAt ?? null : null;

  return (
    <AppShell>
      <ExploreClient
        subjects={subjects ?? []}
        topics={topics ?? []}
        initialItems={initialItems}
        initialCursor={initialCursor}
        isAdmin={user.role === "admin"}
      />
    </AppShell>
  );
}
