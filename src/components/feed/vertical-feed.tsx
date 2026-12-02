"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { FeedMode, FeedVideoItem } from "@/types/domain";
import { FeedVideoCard } from "./feed-video-card";

const MODES: ReadonlyArray<{ id: FeedMode; label: string }> = [
  { id: "for-you", label: "For You" },
  { id: "review", label: "Review" },
  { id: "new", label: "New" },
];

export function VerticalFeed({
  initialItems,
  initialMode,
  userId,
  defaultSpeed,
  autoplay,
}: {
  initialItems: FeedVideoItem[];
  initialMode: FeedMode;
  userId: string;
  defaultSpeed: number;
  autoplay: boolean;
}) {
  const [mode, setMode] = useState<FeedMode>(initialMode);
  const [items, setItems] = useState<FeedVideoItem[]>(initialItems);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingMode, setLoadingMode] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(initialItems.length > 0);
  const [globalMuted, setGlobalMuted] = useState(false);
  const [activePlaying, setActivePlaying] = useState(false);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const switchMode = useCallback(async (nextMode: FeedMode) => {
    setMode(nextMode);
    setLoadingMode(true);
    setActiveIndex(0);
    setHasMore(true);

    if (scrollerRef.current) {
      scrollerRef.current.scrollTo({ top: 0 });
    }

    try {
      const res = await fetch(`/api/feed?mode=${nextMode}&limit=12`);
      if (res.ok) {
        const data = (await res.json()) as { items: FeedVideoItem[] };
        setItems(data.items);
        setHasMore(data.items.length > 0);
      }
    } finally {
      setLoadingMode(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || loadingMode || itemsRef.current.length === 0) return;
    setLoadingMore(true);
    try {
      const currentItems = itemsRef.current;
      const excludeAll = Array.from(new Set(currentItems.map((i) => i.id))).join(",");
      const res = await fetch(
        `/api/feed?mode=${mode}&limit=10&exclude=${encodeURIComponent(excludeAll)}`
      );
      if (res.ok) {
        const data = (await res.json()) as { items: FeedVideoItem[] };
        if (data.items.length > 0) {
          setItems((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            const additions = data.items.filter((d) => !seen.has(d.id));
            return [...prev, ...additions];
          });
          return;
        }

        // All unique videos have been reached: recycle oldest / recall-priority concepts
        // excluding only the most recent 1-2 items to avoid immediate back-to-back repeats
        const tailCount = currentItems.length > 2 ? 2 : currentItems.length > 1 ? 1 : 0;
        const recentTail = currentItems
          .slice(-tailCount)
          .map((i) => i.id)
          .join(",");
        const recycleRes = await fetch(
          `/api/feed?mode=${mode}&limit=10&recycle=1&exclude=${encodeURIComponent(recentTail)}`
        );
        if (recycleRes.ok) {
          const recycleData = (await recycleRes.json()) as { items: FeedVideoItem[] };
          if (recycleData.items.length > 0) {
            setItems((prev) => [...prev, ...recycleData.items]);
          } else {
            setHasMore(false);
          }
        }
      }
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMode, loadingMore, mode]);

  // Ensure initial short lists preload the next cycle proactively
  useEffect(() => {
    if (items.length > 0 && activeIndex >= items.length - 3) {
      void loadMore();
    }
  }, [activeIndex, items.length, loadMore]);

  const handleScroll = () => {
    const el = scrollerRef.current;
    if (!el || el.clientHeight <= 0) return;
    const nextIdx = Math.round(el.scrollTop / el.clientHeight);
    if (nextIdx !== activeIndex && nextIdx >= 0 && nextIdx < items.length) {
      setActiveIndex(nextIdx);
    }
    if (nextIdx >= items.length - 3) {
      void loadMore();
    }
  };

  // Desktop ArrowUp / ArrowDown / J / K vertical navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      const el = scrollerRef.current;
      if (!el) return;

      if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") {
        e.preventDefault();
        const nextIdx = Math.min(items.length - 1, activeIndex + 1);
        el.scrollTo({ top: nextIdx * el.clientHeight, behavior: "smooth" });
      } else if (e.key === "ArrowUp" || e.key === "k" || e.key === "K") {
        e.preventDefault();
        const prevIdx = Math.max(0, activeIndex - 1);
        el.scrollTo({ top: prevIdx * el.clientHeight, behavior: "smooth" });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, items.length]);

  const emptyMessage =
    mode === "review"
      ? "No reviews due."
      : mode === "new"
      ? "You're caught up."
      : "Upload your first video.";

  return (
    <div className="h-dvh w-full flex flex-col items-center bg-black md:bg-surface-primary">
      {/* Edge-to-edge mobile vertical player; full-height 9:16 theater frame on desktop */}
      <div className="relative w-full h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom,0px))] md:h-dvh md:max-w-[calc(100dvh*9/16)] md:min-w-[380px] overflow-hidden bg-black">
        {/* Compact Feed Mode Selector (hidden while active video is playing) */}
        <header
          className={`absolute top-0 inset-x-0 z-30 safe-pt px-4 pt-3 pb-2 bg-gradient-to-b from-black/75 to-transparent transition-opacity duration-150 ${
            items.length > 0 && !loadingMode && activePlaying
              ? "opacity-0 pointer-events-none"
              : "opacity-100 pointer-events-none"
          }`}
        >
          <div
            className={`flex items-center justify-center gap-5 ${
              items.length > 0 && !loadingMode && activePlaying
                ? "pointer-events-none"
                : "pointer-events-auto"
            }`}
          >
            {MODES.map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void switchMode(m.id)}
                  className={`text-sm pb-1 transition-colors cursor-pointer ${
                    active
                      ? "text-white font-semibold border-b-2 border-white"
                      : "text-white/60 hover:text-white/90 font-normal"
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </header>

        {loadingMode ? (
          <div className="w-full h-full flex items-center justify-center text-white/70 text-sm">
            Loading...
          </div>
        ) : items.length === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center bg-surface-primary text-ink-primary">
            <p className="text-base font-medium mb-4">{emptyMessage}</p>
            {mode !== "for-you" ? (
              <button
                type="button"
                onClick={() => void switchMode("for-you")}
                className="btn-primary px-4 py-2 text-sm font-medium rounded-md cursor-pointer"
              >
                Open For You
              </button>
            ) : (
              <Link
                href="/upload"
                className="btn-primary px-4 py-2 text-sm font-medium rounded-md"
              >
                Upload video
              </Link>
            )}
          </div>
        ) : (
          <div
            ref={scrollerRef}
            onScroll={handleScroll}
            className="w-full h-full overflow-y-scroll feed-snap-container no-scrollbar"
          >
            {items.map((item, idx) => (
              <div key={`${item.id}-${idx}`} className="w-full h-full feed-snap-item">
                <FeedVideoCard
                  video={item}
                  userId={userId}
                  isActive={idx === activeIndex}
                  mountMedia={Math.abs(idx - activeIndex) <= 1}
                  defaultSpeed={defaultSpeed}
                  autoplay={autoplay}
                  globalMuted={globalMuted}
                  onToggleGlobalMute={() => setGlobalMuted((prev) => !prev)}
                  onPlayingChange={(playing) => {
                    if (idx === activeIndex) {
                      setActivePlaying(playing);
                    }
                  }}
                  onRecallSubmitted={(videoId) => {
                    setItems((prev) =>
                      prev.map((v, i) =>
                        v.id === videoId && i === idx ? { ...v, isDueReview: false } : v
                      )
                    );
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
