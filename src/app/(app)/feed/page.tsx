import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { fetchFeedVideos } from "@/lib/videos/queries";
import { AppShell } from "@/components/nav/app-shell";
import { VerticalFeed } from "@/components/feed/vertical-feed";
import type { FeedMode } from "@/types/domain";

export default async function FeedPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const params = await searchParams;
  const mode: FeedMode =
    params.mode === "review" || params.mode === "new" ? params.mode : "for-you";

  const user = await getAuthenticatedUserContext();
  const supabase = await createClient();

  const items = await fetchFeedVideos({
    supabase,
    userId: user.id,
    mode,
    preferredSubjectIds: user.preferences.preferredSubjectIds,
    userSemester: user.semester,
    dailyNewLimit: user.preferences.dailyNewLimit,
    limit: 12,
  });

  return (
    <AppShell immersiveFeed>
      <VerticalFeed
        initialItems={items}
        initialMode={mode}
        userId={user.id}
        defaultSpeed={user.preferences.defaultPlaybackSpeed}
        autoplay={user.preferences.autoplay}
      />
    </AppShell>
  );
}
