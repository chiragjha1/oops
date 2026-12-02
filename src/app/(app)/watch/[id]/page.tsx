import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedUserContext } from "@/lib/auth/session";
import { fetchSingleVideo } from "@/lib/videos/queries";
import { AppShell } from "@/components/nav/app-shell";
import { WatchPlayerWrapper } from "@/components/feed/watch-player-wrapper";

export default async function WatchVideoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await getAuthenticatedUserContext();
  const supabase = await createClient();
  const video = await fetchSingleVideo(supabase, user.id, id);

  if (!video) {
    notFound();
  }

  return (
    <AppShell immersiveFeed>
      <div className="h-dvh w-full flex flex-col items-center justify-center bg-surface-primary md:py-4">
        <div className="relative w-full h-[calc(100dvh-3.5rem)] md:h-[calc(100dvh-2rem)] md:max-w-[430px] md:border md:border-line-subtle md:rounded-md overflow-hidden bg-black">
          <div className="absolute top-3 left-3 z-30 safe-pt">
            <Link
              href="/explore"
              aria-label="Back"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-black/60 text-white rounded-md hover:bg-black/80"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </Link>
          </div>
          <WatchPlayerWrapper
            video={video}
            userId={user.id}
            defaultSpeed={user.preferences.defaultPlaybackSpeed}
            autoplay={user.preferences.autoplay}
          />
        </div>
      </div>
    </AppShell>
  );
}
