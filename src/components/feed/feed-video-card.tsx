"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  Bookmark,
  Captions,
  FastForward,
  Flag,
  Gauge,
  Maximize2,
  MessageSquare,
  Minimize2,
  Play,
  RotateCcw,
  Share2,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { FeedVideoItem } from "@/types/domain";
import { createClient } from "@/lib/supabase/client";
import { formatDuration } from "@/lib/videos/validation";
import { RecallPanel } from "./recall-panel";
import { ReportModal } from "./report-modal";
import { CommentsSheet } from "./comments-sheet";

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

export function FeedVideoCard({
  video,
  userId,
  isActive,
  mountMedia,
  defaultSpeed,
  autoplay,
  globalMuted,
  onToggleGlobalMute,
  onBookmarkChanged,
  onRecallSubmitted,
  onPlayingChange,
}: {
  video: FeedVideoItem;
  userId: string;
  isActive: boolean;
  mountMedia: boolean;
  defaultSpeed: number;
  autoplay: boolean;
  globalMuted: boolean;
  onToggleGlobalMute: () => void;
  onBookmarkChanged?: (videoId: string, bookmarked: boolean) => void;
  onRecallSubmitted?: (videoId: string) => void;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [mediaUrls, setMediaUrls] = useState({
    videoUrl: video.videoUrl,
    thumbnailUrl: video.thumbnailUrl,
    captionUrl: video.captionUrl,
  });
  const urlRefreshAttemptedRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.durationSeconds ?? 0);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(defaultSpeed);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isFastForwarding, setIsFastForwarding] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const [bookmarked, setBookmarked] = useState(video.bookmarked);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [recallNotice, setRecallNotice] = useState<string | null>(null);

  const [recallSheetOpen, setRecallSheetOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const recalledThisViewRef = useRef(false);
  const userPausedRef = useRef(false);
  const pendingDeltaRef = useRef(0);
  const lastTickTimeRef = useRef<number | null>(null);
  const lastFlushMsRef = useRef<number>(0);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTriggeredRef = useRef(false);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const isPortrait =
    video.width && video.height ? video.height >= video.width : true;

  const flushWatchProgress = useCallback(
    (useBeacon: boolean = false) => {
      const el = videoRef.current;
      const position = el ? el.currentTime : 0;
      const dur = el && Number.isFinite(el.duration) ? el.duration : 0;
      const delta = pendingDeltaRef.current;
      if (delta < 0.5 && position <= 0) return;

      pendingDeltaRef.current = 0;
      lastFlushMsRef.current = Date.now();

      const completed = dur > 0 && position >= Math.max(0, dur - 2);
      const payload = JSON.stringify({
        videoId: video.id,
        positionSeconds: position,
        watchedSecondsDelta: delta,
        completed,
      });

      if (useBeacon && typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon(
          "/api/watch-progress",
          new Blob([payload], { type: "application/json" })
        );
        return;
      }

      fetch("/api/watch-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    },
    [video.id]
  );

  // Reset playback position and session flags when scrolling away from a slide
  useEffect(() => {
    const el = videoRef.current;
    if (!isActive) {
      userPausedRef.current = false;
      recalledThisViewRef.current = false;
      if (el) {
        if (!el.paused) {
          el.pause();
          flushWatchProgress(false);
        }
        if (el.currentTime > 0) {
          el.currentTime = 0;
        }
      }
    }
  }, [isActive, flushWatchProgress]);

  // Notify parent when active playback state changes (hides top mode bar while playing)
  useEffect(() => {
    if (isActive) {
      onPlayingChange?.(isPlaying);
    }
  }, [isActive, isPlaying, onPlayingChange]);

  // Sync playback rate & mute independently without re-triggering play/pause
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.playbackRate = isFastForwarding ? 2 : playbackSpeed;
    el.muted = globalMuted;
  }, [playbackSpeed, globalMuted, isFastForwarding]);

  // Sync playback state with active slide & modal state
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (!isActive || recallSheetOpen || commentsOpen || reportOpen) {
      if (!el.paused) {
        el.pause();
        flushWatchProgress(false);
      }
      return;
    }

    if (autoplay && !userPausedRef.current && el.paused) {
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {
          // If browser blocks unmuted autoplay, retry muted
          el.muted = true;
          el.play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
        });
    }
  }, [
    isActive,
    recallSheetOpen,
    commentsOpen,
    reportOpen,
    autoplay,
    flushWatchProgress,
  ]);

  // Pause & flush on page hide
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        const el = videoRef.current;
        if (el && !el.paused) el.pause();
        flushWatchProgress(true);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      flushWatchProgress(true);
    };
  }, [flushWatchProgress]);

  // Fullscreen change listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const togglePlayPause = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      userPausedRef.current = false;
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    } else {
      userPausedRef.current = true;
      el.pause();
      setIsPlaying(false);
      flushWatchProgress(false);
    }
  }, [flushWatchProgress]);

  const cycleSpeed = () => {
    const currentIdx = SPEED_OPTIONS.findIndex((s) => s === playbackSpeed);
    const nextSpeed = SPEED_OPTIONS[(currentIdx + 1) % SPEED_OPTIONS.length] ?? 1;
    setPlaybackSpeed(nextSpeed);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextSpeed;
    }
  };

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        await container.requestFullscreen();
      }
    } catch {
      // Fullscreen unsupported
    }
  }, []);

  // Keyboard shortcuts when active
  useEffect(() => {
    if (!isActive) return;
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
      if (e.code === "Space") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key === "m" || e.key === "M") {
        onToggleGlobalMute();
      } else if (e.key === "r" || e.key === "R") {
        setRecallSheetOpen((prev) => !prev);
      } else if (e.key === "f" || e.key === "F") {
        void toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, onToggleGlobalMute, toggleFullscreen, togglePlayPause]);

  const handleToggleBookmark = async () => {
    if (bookmarkBusy) return;
    setBookmarkBusy(true);
    const nextState = !bookmarked;
    setBookmarked(nextState);
    try {
      const supabase = createClient();
      if (nextState) {
        await supabase.from("bookmarks").upsert(
          { user_id: userId, video_id: video.id },
          { onConflict: "user_id,video_id" }
        );
      } else {
        await supabase
          .from("bookmarks")
          .delete()
          .eq("user_id", userId)
          .eq("video_id", video.id);
      }
      onBookmarkChanged?.(video.id, nextState);
    } catch {
      setBookmarked(!nextState);
    } finally {
      setBookmarkBusy(false);
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/watch/${video.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: video.title, url });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setShareNote("Link copied");
        setTimeout(() => setShareNote(null), 2000);
      }
    } catch {
      // Cancelled share
    }
  };

  const handleVideoError = async () => {
    if (urlRefreshAttemptedRef.current) {
      setMediaError("Unable to load video.");
      return;
    }
    urlRefreshAttemptedRef.current = true;
    try {
      const res = await fetch("/api/media/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoIds: [video.id] }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          urls: Record<
            string,
            { videoUrl: string | null; thumbnailUrl: string | null; captionUrl: string | null }
          >;
        };
        const refreshed = data.urls[video.id];
        if (refreshed?.videoUrl) {
          setMediaUrls(refreshed);
          setMediaError(null);
          return;
        }
      }
    } catch {
      // Fall through to error message
    }
    setMediaError("Unable to load video.");
  };

  const handleJumpToTimestamp = (seconds: number) => {
    setRecallSheetOpen(false);
    const el = videoRef.current;
    if (el) {
      el.currentTime = seconds;
      setCurrentTime(seconds);
      userPausedRef.current = false;
      el.play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    }
  };

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const handleVideoPointerDown = (e: PointerEvent<HTMLVideoElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    clearHoldTimer();
    holdTriggeredRef.current = false;
    pointerStartRef.current = { x: e.clientX, y: e.clientY };

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
    const isSideZone = relX <= 0.3 || relX >= 0.7;

    if (isSideZone) {
      holdTimerRef.current = setTimeout(() => {
        holdTriggeredRef.current = true;
        setIsFastForwarding(true);
        const el = videoRef.current;
        if (el) {
          el.playbackRate = 2;
          if (el.paused) {
            userPausedRef.current = false;
            el.play()
              .then(() => setIsPlaying(true))
              .catch(() => {});
          }
        }
      }, 220);
    }
  };

  const endVideoPointer = (e: PointerEvent<HTMLVideoElement> | null, triggerTap: boolean) => {
    clearHoldTimer();
    if (holdTriggeredRef.current) {
      holdTriggeredRef.current = false;
      setIsFastForwarding(false);
      if (videoRef.current) {
        videoRef.current.playbackRate = playbackSpeed;
      }
      pointerStartRef.current = null;
      return;
    }
    if (triggerTap && e && pointerStartRef.current) {
      const moved = Math.hypot(
        e.clientX - pointerStartRef.current.x,
        e.clientY - pointerStartRef.current.y
      );
      pointerStartRef.current = null;
      if (moved < 12) {
        togglePlayPause();
      }
      return;
    }
    pointerStartRef.current = null;
  };

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-black text-white select-none overflow-hidden flex items-center justify-center"
    >
      {/* Top-right minimal player utilities (Mute, Captions, Fullscreen) */}
      <div className="absolute top-3 right-3 z-30 safe-pt flex items-center gap-1.5">
        {mediaUrls.captionUrl && (
          <button
            type="button"
            onClick={() => setCaptionsEnabled((prev) => !prev)}
            aria-label="Toggle captions"
            className={`p-2 rounded-full bg-black/45 cursor-pointer ${
              captionsEnabled ? "text-white" : "text-white/45"
            }`}
          >
            <Captions className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onToggleGlobalMute}
          aria-label={globalMuted ? "Unmute" : "Mute"}
          className="p-2 rounded-full bg-black/45 text-white cursor-pointer"
        >
          {globalMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          className="p-2 rounded-full bg-black/45 text-white cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Video Player or Thumbnail Placeholder */}
      {mountMedia && mediaUrls.videoUrl ? (
        <video
          ref={videoRef}
          src={mediaUrls.videoUrl}
          poster={mediaUrls.thumbnailUrl ?? undefined}
          playsInline
          preload={isActive ? "auto" : "metadata"}
          muted={globalMuted}
          crossOrigin="anonymous"
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={handleVideoPointerDown}
          onPointerUp={(e) => endVideoPointer(e, true)}
          onPointerCancel={() => endVideoPointer(null, false)}
          onPointerLeave={() => endVideoPointer(null, false)}
          onLoadedMetadata={(e) => {
            const el = e.currentTarget;
            if (Number.isFinite(el.duration) && el.duration > 0) {
              setDuration(el.duration);
              if (el.currentTime > 0 && !isActive) {
                el.currentTime = 0;
              }
            }
          }}
          onSeeked={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
          }}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            const nowPos = el.currentTime;
            setCurrentTime(nowPos);
            if (!el.paused && lastTickTimeRef.current !== null) {
              const dt = Math.max(0, Math.min(2, nowPos - lastTickTimeRef.current));
              pendingDeltaRef.current += dt;
            }
            lastTickTimeRef.current = nowPos;

            if (Date.now() - lastFlushMsRef.current > 5000) {
              flushWatchProgress(false);
            }
          }}
          onPlay={() => {
            setIsPlaying(true);
            const el = videoRef.current;
            if (el) {
              setCurrentTime(el.currentTime);
              lastTickTimeRef.current = el.currentTime;
            }
          }}
          onPause={() => {
            setIsPlaying(false);
            lastTickTimeRef.current = null;
          }}
          onEnded={() => {
            setIsPlaying(false);
            setIsFastForwarding(false);
            flushWatchProgress(false);
            if (!recalledThisViewRef.current) {
              setRecallSheetOpen(true);
            }
          }}
          onWaiting={() => setBuffering(true)}
          onCanPlay={() => setBuffering(false)}
          onPlaying={() => setBuffering(false)}
          onError={() => void handleVideoError()}
          className={`w-full h-full ${isPortrait ? "object-cover" : "object-contain"} cursor-pointer touch-pan-y`}
        >
          {mediaUrls.captionUrl && captionsEnabled && (
            <track kind="captions" src={mediaUrls.captionUrl} default label="Captions" />
          )}
        </video>
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-black">
          {mediaUrls.thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={mediaUrls.thumbnailUrl}
              alt={video.title}
              className={`w-full h-full ${isPortrait ? "object-cover" : "object-contain"} opacity-90`}
            />
          ) : null}
        </div>
      )}

      {/* 2x Fast-Forward Indicator */}
      {isFastForwarding && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/70 text-xs font-medium text-white pointer-events-none">
          <FastForward className="w-3.5 h-3.5" />
          <span>2x</span>
        </div>
      )}

      {/* Center Play Indicator (only while paused & not buffering) */}
      {mountMedia && !isPlaying && !buffering && !mediaError && (
        <button
          type="button"
          onClick={togglePlayPause}
          aria-label="Play video"
          className="absolute inset-0 m-auto w-14 h-14 flex items-center justify-center rounded-full bg-black/50 text-white cursor-pointer"
        >
          <Play className="w-6 h-6 ml-0.5" fill="currentColor" />
        </button>
      )}

      {buffering && isActive && !mediaError && (
        <div
          role="status"
          aria-label="Loading video"
          className="absolute inset-0 m-auto w-9 h-9 rounded-full border-2 border-white/25 border-t-white animate-spin pointer-events-none"
        />
      )}

      {mediaError && (
        <div className="absolute inset-x-6 top-1/2 -translate-y-1/2 text-center space-y-2">
          <p className="text-sm text-white/90">{mediaError}</p>
          <button
            type="button"
            onClick={() => {
              urlRefreshAttemptedRef.current = false;
              void handleVideoError();
            }}
            className="px-4 py-2 text-xs font-medium bg-white text-black rounded-md cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Bottom Scrim + Metadata (paused/scrubbing only) + Right Action Rail (always visible) */}
      <div
        className={`absolute inset-x-0 bottom-0 z-10 pointer-events-none pt-16 pb-3.5 px-4 transition-opacity duration-150 ${
          !isPlaying || isScrubbing
            ? "bg-gradient-to-t from-black/80 via-black/35 to-transparent"
            : ""
        }`}
      >
        <div className="flex items-end justify-between gap-3">
          {/* Metadata (visible only when paused or scrubbing) */}
          <div
            className={`min-w-0 flex-1 space-y-1 pr-2 transition-opacity duration-150 ${
              !isPlaying || isScrubbing
                ? "opacity-100 pointer-events-auto"
                : "opacity-0 pointer-events-none"
            }`}
          >
            <div className="text-xs text-white/75 truncate">
              {video.subjectName}
              {video.topicName ? ` · ${video.topicName}` : ""}
            </div>
            <h2 className="text-sm font-semibold leading-snug line-clamp-2">{video.title}</h2>
            {video.description && (
              <p className="text-xs text-white/80 leading-snug line-clamp-2">{video.description}</p>
            )}
            <p className="text-xs text-white/70">{video.uploaderName}</p>
            {duration > 0 && (
              <p className="font-mono text-[11px] tabular-nums text-white/85 pt-0.5">
                {formatDuration(currentTime)} / {formatDuration(duration)}
              </p>
            )}
          </div>

          {/* Right-edge Secondary Actions (always visible) */}
          <div className="flex flex-col items-center gap-3.5 pointer-events-auto shrink-0 pb-1">
            <button
              type="button"
              onClick={() => setRecallSheetOpen(true)}
              aria-label="Review concept"
              className="flex flex-col items-center gap-0.5 text-[11px] text-white/90 hover:text-white cursor-pointer min-w-[40px]"
            >
              <RotateCcw className="w-5 h-5" strokeWidth={1.75} />
              <span>Recall</span>
            </button>

            <button
              type="button"
              onClick={() => setCommentsOpen(true)}
              aria-label="Comments"
              className="flex flex-col items-center gap-0.5 text-[11px] text-white/90 hover:text-white cursor-pointer min-w-[40px]"
            >
              <MessageSquare className="w-5 h-5" strokeWidth={1.75} />
              <span>Comments</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleBookmark()}
              aria-label={bookmarked ? "Remove bookmark" : "Save video"}
              className="flex flex-col items-center gap-0.5 text-[11px] text-white/90 hover:text-white cursor-pointer min-w-[40px]"
            >
              <Bookmark
                className="w-5 h-5"
                strokeWidth={1.75}
                fill={bookmarked ? "currentColor" : "none"}
              />
              <span>{bookmarked ? "Saved" : "Save"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Share video"
              className="flex flex-col items-center gap-0.5 text-[11px] text-white/90 hover:text-white cursor-pointer min-w-[40px]"
            >
              <Share2 className="w-5 h-5" strokeWidth={1.75} />
              <span>Share</span>
            </button>

            <button
              type="button"
              onClick={cycleSpeed}
              aria-label="Playback speed"
              className="flex flex-col items-center gap-0.5 text-[11px] text-white/85 hover:text-white cursor-pointer min-w-[40px]"
            >
              <Gauge className="w-4 h-4" strokeWidth={1.75} />
              <span>{playbackSpeed}x</span>
            </button>

            <button
              type="button"
              onClick={() => setReportOpen(true)}
              aria-label="Report video"
              className="flex flex-col items-center gap-0.5 text-[11px] text-white/75 hover:text-white cursor-pointer min-w-[40px]"
            >
              <Flag className="w-4 h-4" strokeWidth={1.75} />
              <span>Report</span>
            </button>
          </div>
        </div>
      </div>

      {(shareNote || recallNotice) && (
        <div className="absolute bottom-6 left-4 z-20 px-2.5 py-1 rounded bg-black/75 text-xs text-white pointer-events-none">
          {shareNote || recallNotice}
        </div>
      )}

      {/* Edge-to-edge ultra-thin Reels progress hairline (seekable on touch/drag) */}
      <div className="absolute inset-x-0 bottom-0 z-20 h-4 flex items-end">
        <div
          className={`w-full bg-white/25 transition-all pointer-events-none ${
            isScrubbing ? "h-1" : "h-[2px]"
          }`}
        >
          <div className="h-full bg-white" style={{ width: `${progressPct}%` }} />
        </div>
        <input
          type="range"
          aria-label="Seek video"
          min={0}
          max={duration > 0 ? duration : 100}
          step={0.25}
          value={Math.min(currentTime, duration > 0 ? duration : 100)}
          onPointerDown={() => setIsScrubbing(true)}
          onPointerUp={() => setIsScrubbing(false)}
          onPointerCancel={() => setIsScrubbing(false)}
          onChange={(e) => {
            const nextTime = Number(e.target.value);
            setCurrentTime(nextTime);
            if (videoRef.current) {
              videoRef.current.currentTime = nextTime;
            }
          }}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        />
      </div>

      {/* End-of-video or Voluntary Recall Sheet */}
      {recallSheetOpen && (
        <RecallPanel
          video={video}
          mode="sheet"
          onClose={() => setRecallSheetOpen(false)}
          onJumpToTimestamp={handleJumpToTimestamp}
          onSubmitted={() => {
            recalledThisViewRef.current = true;
            setRecallSheetOpen(false);
            setRecallNotice("Review saved");
            setTimeout(() => setRecallNotice(null), 2500);
            onRecallSubmitted?.(video.id);
          }}
        />
      )}

      {/* Comments & Replies Sheet */}
      {commentsOpen && (
        <CommentsSheet
          videoId={video.id}
          videoTitle={video.title}
          onClose={() => setCommentsOpen(false)}
        />
      )}

      {/* Report Modal */}
      {reportOpen && (
        <ReportModal
          videoId={video.id}
          videoTitle={video.title}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  );
}
