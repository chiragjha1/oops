import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { UserContextSummary } from "@/types/domain";

export const getAuthenticatedUserContext = cache(
  async (): Promise<UserContextSummary> => {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      redirect("/login");
    }

    const [{ data: profile }, { data: prefs }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("user_preferences").select("*").eq("user_id", user.id).maybeSingle(),
    ]);

    const fallbackName =
      (user.user_metadata?.display_name as string | undefined) ||
      (user.user_metadata?.full_name as string | undefined) ||
      user.email?.split("@")[0] ||
      "Student";

    return {
      id: user.id,
      email: user.email ?? "",
      displayName: profile?.display_name ?? fallbackName,
      avatarUrl: profile?.avatar_url ?? null,
      semester: profile?.semester ?? null,
      role: profile?.role ?? "student",
      preferences: {
        theme: prefs?.theme ?? "system",
        defaultPlaybackSpeed: Number(prefs?.default_playback_speed ?? 1),
        autoplay: prefs?.autoplay ?? true,
        dailyNewLimit: prefs?.daily_new_limit ?? 10,
        remindersEnabled: prefs?.reminders_enabled ?? false,
        reminderHour: prefs?.reminder_hour ?? 19,
        preferredSubjectIds: prefs?.preferred_subject_ids ?? [],
      },
    };
  }
);
