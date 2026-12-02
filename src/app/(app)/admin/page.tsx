import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { AppShell } from "@/components/nav/app-shell";
import { AdminClient, type AdminReportItem } from "@/components/admin/admin-client";

export default async function AdminPage() {
  const user = await getAuthenticatedUserContext();
  if (user.role !== "admin") {
    redirect("/feed");
  }

  const supabase = await createClient();
  const [{ data: subjects }, { data: rawReports }] = await Promise.all([
    supabase.from("subjects").select("*").order("name", { ascending: true }),
    supabase
      .from("reports")
      .select(
        `
        id, video_id, reason, details, resolution_state, created_at,
        videos ( title ),
        profiles!reports_reporter_id_fkey ( display_name )
      `
      )
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const reports: AdminReportItem[] = (
    (rawReports ?? []) as unknown as Array<{
      id: string;
      video_id: string;
      reason: string;
      details: string | null;
      resolution_state: "open" | "dismissed" | "removed";
      created_at: string;
      videos: { title: string } | null;
      profiles: { display_name: string } | null;
    }>
  ).map((r) => ({
    id: r.id,
    videoId: r.video_id,
    videoTitle: r.videos?.title ?? "Deleted video",
    reporterName: r.profiles?.display_name ?? "Student",
    reason: r.reason,
    details: r.details,
    resolutionState: r.resolution_state,
    createdAt: r.created_at,
  }));

  return (
    <AppShell>
      <AdminClient initialSubjects={subjects ?? []} initialReports={reports} />
    </AppShell>
  );
}
