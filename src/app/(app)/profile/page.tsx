import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { AppShell } from "@/components/nav/app-shell";
import { ProfileClient, type ProfileAnalytics } from "@/components/profile/profile-client";
import type { SubjectRow } from "@/types/domain";

export default async function ProfilePage() {
  const user = await getAuthenticatedUserContext();
  const supabase = await createClient();

  const now = new Date();
  const todayUtcStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  ).toISOString();

  const fourteenDaysAgo = new Date(now.getTime() - 13 * 86_400_000);
  const fourteenDaysIso = new Date(
    Date.UTC(
      fourteenDaysAgo.getUTCFullYear(),
      fourteenDaysAgo.getUTCMonth(),
      fourteenDaysAgo.getUTCDate()
    )
  ).toISOString();

  const [
    { data: subjects },
    { count: reviewedToday },
    { count: dueNow },
    { count: newEncountered },
    { data: reviewEvents },
    { data: uploads },
  ] = await Promise.all([
    supabase.from("subjects").select("*").order("name", { ascending: true }),
    supabase
      .from("review_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("reviewed_at", todayUtcStart),
    supabase
      .from("user_learning_state")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("recall_question_id", null)
      .lte("due", now.toISOString()),
    supabase
      .from("user_learning_state")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("recall_question_id", null),
    supabase
      .from("review_events")
      .select("rating, reviewed_at, videos ( subject_id, subjects ( name ) )")
      .eq("user_id", user.id)
      .gte("reviewed_at", fourteenDaysIso)
      .order("reviewed_at", { ascending: true })
      .limit(500),
    supabase
      .from("videos")
      .select("id, title, created_at, subjects ( name )")
      .eq("uploader_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const subjectMap = new Map<string, SubjectRow>((subjects ?? []).map((s) => [s.id, s]));
  const preferredSubjects = user.preferences.preferredSubjectIds
    .map((id) => subjectMap.get(id))
    .filter((s): s is SubjectRow => Boolean(s));

  const dayCounts = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    dayCounts.set(key, 0);
  }

  const ratingBreakdown = { again: 0, hard: 0, good: 0, easy: 0 };
  const bySubjectMap = new Map<string, number>();

  for (const ev of (reviewEvents ?? []) as unknown as Array<{
    rating: number;
    reviewed_at: string;
    videos: { subject_id: string; subjects: { name: string } | null } | null;
  }>) {
    const dayKey = ev.reviewed_at.slice(0, 10);
    if (dayCounts.has(dayKey)) {
      dayCounts.set(dayKey, (dayCounts.get(dayKey) ?? 0) + 1);
    }

    if (ev.rating === 1) ratingBreakdown.again++;
    else if (ev.rating === 2) ratingBreakdown.hard++;
    else if (ev.rating === 3) ratingBreakdown.good++;
    else if (ev.rating === 4) ratingBreakdown.easy++;

    const subjName = ev.videos?.subjects?.name;
    if (subjName) {
      bySubjectMap.set(subjName, (bySubjectMap.get(subjName) ?? 0) + 1);
    }
  }

  const dailySeries = Array.from(dayCounts.entries()).map(([isoDay, count]) => ({
    dateLabel: new Date(`${isoDay}T00:00:00Z`).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    }),
    count,
  }));

  const bySubject = Array.from(bySubjectMap.entries())
    .map(([subjectName, count]) => ({ subjectName, count }))
    .sort((a, b) => b.count - a.count);

  const recentUploads = (
    (uploads ?? []) as unknown as Array<{
      id: string;
      title: string;
      created_at: string;
      subjects: { name: string } | null;
    }>
  ).map((u) => ({
    id: u.id,
    title: u.title,
    subjectName: u.subjects?.name ?? "Subject",
    createdAt: u.created_at,
  }));

  const analytics: ProfileAnalytics = {
    reviewedToday: reviewedToday ?? 0,
    dueNow: dueNow ?? 0,
    newEncountered: newEncountered ?? 0,
    dailySeries,
    ratingBreakdown,
    bySubject,
    recentUploads,
  };

  return (
    <AppShell>
      <ProfileClient
        displayName={user.displayName}
        avatarUrl={user.avatarUrl}
        semester={user.semester}
        role={user.role}
        preferredSubjects={preferredSubjects}
        analytics={analytics}
      />
    </AppShell>
  );
}
