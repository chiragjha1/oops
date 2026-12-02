import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { AuthShell } from "@/components/auth/auth-shell";
import { OnboardingForm } from "@/components/auth/onboarding-form";

export default async function OnboardingPage() {
  const user = await getAuthenticatedUserContext();
  const supabase = await createClient();
  const { data: subjects } = await supabase
    .from("subjects")
    .select("*")
    .order("name", { ascending: true });

  return (
    <AuthShell title="Preferences">
      <OnboardingForm
        userId={user.id}
        initialSemester={user.semester}
        initialSubjectIds={user.preferences.preferredSubjectIds}
        subjects={subjects ?? []}
      />
    </AuthShell>
  );
}
