import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { AppShell } from "@/components/nav/app-shell";
import { UploadWorkspace } from "@/components/upload/upload-workspace";

export default async function UploadPage() {
  const user = await getAuthenticatedUserContext();
  const supabase = await createClient();

  const [{ data: subjects }, { data: topics }] = await Promise.all([
    supabase.from("subjects").select("*").order("name", { ascending: true }),
    supabase.from("topics").select("*").order("name", { ascending: true }),
  ]);

  return (
    <AppShell>
      <UploadWorkspace
        userId={user.id}
        userRole={user.role}
        initialSubjects={subjects ?? []}
        initialTopics={topics ?? []}
      />
    </AppShell>
  );
}
