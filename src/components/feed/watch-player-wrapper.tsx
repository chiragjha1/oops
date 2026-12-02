"use client";

import { useState } from "react";
import type { FeedVideoItem } from "@/types/domain";
import { FeedVideoCard } from "./feed-video-card";

export function WatchPlayerWrapper({
  video,
  userId,
  defaultSpeed,
  autoplay,
}: {
  video: FeedVideoItem;
  userId: string;
  defaultSpeed: number;
  autoplay: boolean;
}) {
  const [muted, setMuted] = useState(false);

  return (
    <FeedVideoCard
      video={video}
      userId={userId}
      isActive
      mountMedia
      defaultSpeed={defaultSpeed}
      autoplay={autoplay}
      globalMuted={muted}
      onToggleGlobalMute={() => setMuted((prev) => !prev)}
    />
  );
}
