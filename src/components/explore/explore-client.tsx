"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Search, Play } from "lucide-react";
import type { SubjectRow, TopicRow } from "@/types/domain";
import { formatDuration } from "@/lib/videos/validation";

export interface ExploreVideoItem {
  id: string;
  title: string;
  subjectId: string;
  subjectName: string;
  topicId: string | null;
  topicName: string | null;
  semester: number | null;
  tags: string[];
  uploaderName: string;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  createdAt: string;
}

export function ExploreClient({
  subjects,
  topics,
  initialItems,
  initialCursor,
  isAdmin,
}: {
  subjects: SubjectRow[];
  topics: TopicRow[];
  initialItems: ExploreVideoItem[];
  initialCursor: string | null;
  isAdmin: boolean;
}) {
  const [query, setQuery] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [semester, setSemester] = useState("");
  const [activeTag, setActiveTag] = useState("");
  const [items, setItems] = useState<ExploreVideoItem[]>(initialItems);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const visibleTopics = useMemo(
    () => (subjectId ? topics.filter((t) => t.subject_id === subjectId) : []),
    [topics, subjectId]
  );

  const runSearch = useCallback(
    async (opts: {
      q: string;
      sId: string;
      tId: string;
      sem: string;
      tag: string;
      nextCursor?: string | null;
      append?: boolean;
    }) => {
      if (opts.append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }

      try {
        const sp = new URLSearchParams();
        if (opts.q.trim()) sp.set("q", opts.q.trim());
        if (opts.sId) sp.set("subjectId", opts.sId);
        if (opts.tId) sp.set("topicId", opts.tId);
        if (opts.sem) sp.set("semester", opts.sem);
        if (opts.tag) sp.set("tag", opts.tag);
        if (opts.nextCursor) sp.set("cursor", opts.nextCursor);

        const res = await fetch(`/api/explore?${sp.toString()}`);
        if (res.ok) {
          const data = (await res.json()) as {
            items: ExploreVideoItem[];
            nextCursor: string | null;
          };
          setItems((prev) => (opts.append ? [...prev, ...data.items] : data.items));
          setCursor(data.nextCursor);
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  const didMountRef = useRef(false);

  // Debounced responsive search (skip initial mount since SSR already fetched initialItems)
  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    const timer = setTimeout(() => {
      void runSearch({
        q: query,
        sId: subjectId,
        tId: topicId,
        sem: semester,
        tag: activeTag,
      });
    }, 220);
    return () => clearTimeout(timer);
  }, [query, subjectId, topicId, semester, activeTag, runSearch]);

  return (
    <div className="max-w-5xl mx-auto px-5 py-8 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight">Explore</h1>
        {isAdmin && (
          <Link
            href="/admin"
            className="text-xs font-medium underline underline-offset-4 text-ink-secondary hover:text-ink-primary"
          >
            Manage subjects
          </Link>
        )}
      </div>

      {/* Search & Filters */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles, tags, or uploaders"
            aria-label="Search videos"
            className="w-full h-11 pl-10 pr-3 text-sm bg-surface-primary border border-line-strong rounded-md"
          />
        </div>

        {/* Hierarchical Subject -> Topic navigation */}
        {subjects.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => {
                setSubjectId("");
                setTopicId("");
              }}
              className={`shrink-0 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer ${
                subjectId === ""
                  ? "btn-primary border-transparent"
                  : "border-line-subtle text-ink-secondary hover:text-ink-primary"
              }`}
            >
              All subjects
            </button>
            {subjects.map((subj) => (
              <button
                key={subj.id}
                type="button"
                onClick={() => {
                  setSubjectId(subj.id);
                  setTopicId("");
                }}
                className={`shrink-0 px-3 py-1.5 text-xs font-medium border rounded-md cursor-pointer ${
                  subjectId === subj.id
                    ? "btn-primary border-transparent"
                    : "border-line-subtle text-ink-secondary hover:text-ink-primary"
                }`}
              >
                {subj.name}
              </button>
            ))}
          </div>
        )}

        {visibleTopics.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 pl-2 border-l border-line-strong">
            <button
              type="button"
              onClick={() => setTopicId("")}
              className={`shrink-0 px-2.5 py-1 text-xs border rounded cursor-pointer ${
                topicId === ""
                  ? "border-ink-primary text-ink-primary font-medium"
                  : "border-line-subtle text-ink-muted hover:text-ink-primary"
              }`}
            >
              All topics
            </button>
            {visibleTopics.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => setTopicId(topic.id)}
                className={`shrink-0 px-2.5 py-1 text-xs border rounded cursor-pointer ${
                  topicId === topic.id
                    ? "border-ink-primary text-ink-primary font-medium"
                    : "border-line-subtle text-ink-muted hover:text-ink-primary"
                }`}
              >
                {topic.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by semester"
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            className="h-9 px-2.5 text-xs bg-surface-primary border border-line-strong rounded-md"
          >
            <option value="">All semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <option key={n} value={n}>
                Semester {n}
              </option>
            ))}
          </select>

          {activeTag && (
            <button
              type="button"
              onClick={() => setActiveTag("")}
              className="text-xs px-2.5 py-1 border border-line-strong rounded cursor-pointer"
            >
              Tag: {activeTag} ×
            </button>
          )}
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="space-y-2 animate-pulse">
              <div className="aspect-[9/14] bg-surface-secondary rounded-md" />
              <div className="h-3.5 bg-surface-secondary rounded w-3/4" />
              <div className="h-3 bg-surface-secondary rounded w-1/2" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="py-16 text-center text-sm text-ink-secondary">
          No matching videos.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {items.map((item) => (
              <div key={item.id} className="group space-y-2">
                <Link
                  href={`/watch/${item.id}`}
                  className="block relative aspect-[9/14] bg-black rounded-md overflow-hidden border border-line-subtle"
                >
                  {item.thumbnailUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      loading="lazy"
                      className="w-full h-full object-contain group-hover:opacity-90 transition-opacity"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-white/60">
                      <Play className="w-6 h-6" />
                    </div>
                  )}
                  <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 text-[10px] font-mono bg-black/75 text-white rounded">
                    {formatDuration(item.durationSeconds)}
                  </span>
                </Link>

                <div className="space-y-0.5">
                  <Link
                    href={`/watch/${item.id}`}
                    className="block text-sm font-medium leading-snug line-clamp-2 hover:underline"
                  >
                    {item.title}
                  </Link>
                  <p className="text-xs text-ink-secondary truncate">
                    {item.subjectName}
                    {item.topicName ? ` · ${item.topicName}` : ""}
                  </p>
                  <p className="text-xs text-ink-muted truncate">{item.uploaderName}</p>
                  {item.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {item.tags.slice(0, 3).map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setActiveTag(tag)}
                          className="text-[11px] text-ink-muted hover:text-ink-primary underline cursor-pointer"
                        >
                          #{tag}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {cursor && (
            <div className="pt-4 flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() =>
                  void runSearch({
                    q: query,
                    sId: subjectId,
                    tId: topicId,
                    sem: semester,
                    tag: activeTag,
                    nextCursor: cursor,
                    append: true,
                  })
                }
                className="px-5 py-2 text-xs font-medium border border-line-strong rounded-md hover:bg-surface-secondary cursor-pointer"
              >
                {loadingMore ? "Loading..." : "Load more"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
