"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { BookmarkMinus, Pencil, Play, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatDuration } from "@/lib/videos/validation";
import type { SubjectRow, TopicRow } from "@/types/domain";

export interface LibraryVideoSummary {
  id: string;
  title: string;
  description: string | null;
  subjectId: string;
  subjectName: string;
  topicId: string | null;
  topicName: string | null;
  semester: number | null;
  tags: string[];
  uploaderName: string;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  positionSeconds?: number;
  lastWatchedAt?: string;
  due?: string;
  publicationState?: string;
  processingState?: string;
}

export interface LibraryReviewEventItem {
  id: string;
  videoId: string;
  videoTitle: string;
  subjectId: string;
  subjectName: string;
  topicId: string | null;
  rating: number;
  reviewedAt: string;
}

type LibraryTab =
  | "saved"
  | "continue"
  | "upcoming"
  | "watched"
  | "history"
  | "uploads";

const TABS: ReadonlyArray<{ id: LibraryTab; label: string }> = [
  { id: "saved", label: "Saved" },
  { id: "continue", label: "Continue" },
  { id: "upcoming", label: "Upcoming" },
  { id: "watched", label: "Watched" },
  { id: "history", label: "History" },
  { id: "uploads", label: "Uploads" },
];

const RATING_LABELS: Record<number, string> = {
  1: "Again",
  2: "Hard",
  3: "Good",
  4: "Easy",
};

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LibraryClient({
  userId,
  subjects,
  topics,
  initialSaved,
  initialContinue,
  initialWatched,
  initialUpcoming,
  initialHistory,
  initialUploads,
}: {
  userId: string;
  subjects: SubjectRow[];
  topics: TopicRow[];
  initialSaved: LibraryVideoSummary[];
  initialContinue: LibraryVideoSummary[];
  initialWatched: LibraryVideoSummary[];
  initialUpcoming: LibraryVideoSummary[];
  initialHistory: LibraryReviewEventItem[];
  initialUploads: LibraryVideoSummary[];
}) {
  const [tab, setTab] = useState<LibraryTab>("saved");
  const [subjectId, setSubjectId] = useState("");
  const [topicId, setTopicId] = useState("");

  const [saved, setSaved] = useState(initialSaved);
  const [uploads, setUploads] = useState(initialUploads);
  const [editingUpload, setEditingUpload] = useState<LibraryVideoSummary | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSubjectId, setEditSubjectId] = useState("");
  const [editTopicId, setEditTopicId] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const visibleTopics = useMemo(
    () => (subjectId ? topics.filter((t) => t.subject_id === subjectId) : []),
    [topics, subjectId]
  );

  const editTopics = useMemo(
    () => (editSubjectId ? topics.filter((t) => t.subject_id === editSubjectId) : []),
    [topics, editSubjectId]
  );

  const filterVideos = useCallback(
    (list: LibraryVideoSummary[]) =>
      list.filter((item) => {
        if (subjectId && item.subjectId !== subjectId) return false;
        if (topicId && item.topicId !== topicId) return false;
        return true;
      }),
    [subjectId, topicId]
  );

  const filteredSaved = useMemo(() => filterVideos(saved), [filterVideos, saved]);
  const filteredContinue = useMemo(
    () => filterVideos(initialContinue),
    [filterVideos, initialContinue]
  );
  const filteredWatched = useMemo(
    () => filterVideos(initialWatched),
    [filterVideos, initialWatched]
  );
  const filteredUpcoming = useMemo(
    () => filterVideos(initialUpcoming),
    [filterVideos, initialUpcoming]
  );
  const filteredUploads = useMemo(() => filterVideos(uploads), [filterVideos, uploads]);

  const filteredHistory = useMemo(
    () =>
      initialHistory.filter((ev) => {
        if (subjectId && ev.subjectId !== subjectId) return false;
        if (topicId && ev.topicId !== topicId) return false;
        return true;
      }),
    [initialHistory, subjectId, topicId]
  );

  const handleRemoveBookmark = async (videoId: string) => {
    setSaved((prev) => prev.filter((item) => item.id !== videoId));
    const supabase = createClient();
    await supabase
      .from("bookmarks")
      .delete()
      .eq("user_id", userId)
      .eq("video_id", videoId);
  };

  const openEdit = (video: LibraryVideoSummary) => {
    setEditingUpload(video);
    setEditTitle(video.title);
    setEditDesc(video.description ?? "");
    setEditSubjectId(video.subjectId);
    setEditTopicId(video.topicId ?? "");
  };

  const saveEdit = async () => {
    if (!editingUpload || !editTitle.trim()) return;
    setEditSaving(true);
    try {
      const res = await fetch(`/api/videos/${editingUpload.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDesc.trim() || null,
          subjectId: editSubjectId,
          topicId: editTopicId || null,
        }),
      });
      if (res.ok) {
        const nextSubjName =
          subjects.find((s) => s.id === editSubjectId)?.name ?? editingUpload.subjectName;
        const nextTopicName =
          topics.find((t) => t.id === editTopicId)?.name ?? null;

        setUploads((prev) =>
          prev.map((u) =>
            u.id === editingUpload.id
              ? {
                  ...u,
                  title: editTitle.trim(),
                  description: editDesc.trim() || null,
                  subjectId: editSubjectId,
                  subjectName: nextSubjName,
                  topicId: editTopicId || null,
                  topicName: nextTopicName,
                }
              : u
          )
        );
        setEditingUpload(null);
      }
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteUpload = async (videoId: string) => {
    setDeleteBusy(true);
    try {
      const res = await fetch(`/api/videos/${videoId}`, { method: "DELETE" });
      if (res.ok) {
        setUploads((prev) => prev.filter((u) => u.id !== videoId));
        setSaved((prev) => prev.filter((s) => s.id !== videoId));
        setConfirmDeleteId(null);
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  const renderVideoList = (
    items: LibraryVideoSummary[],
    emptyLabel: string,
    kind: "saved" | "continue" | "upcoming" | "watched" | "uploads"
  ) => {
    if (items.length === 0) {
      return <p className="py-12 text-sm text-ink-secondary">{emptyLabel}</p>;
    }

    return (
      <div className="divide-y divide-line-subtle border-y border-line-subtle">
        {items.map((item) => (
          <div key={item.id} className="py-3.5 flex items-center gap-3.5">
            <Link
              href={`/watch/${item.id}`}
              className="w-14 h-20 shrink-0 bg-black rounded overflow-hidden border border-line-subtle flex items-center justify-center"
            >
              {item.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.thumbnailUrl}
                  alt={item.title}
                  className="w-full h-full object-contain"
                />
              ) : (
                <Play className="w-4 h-4 text-white/60" />
              )}
            </Link>

            <div className="min-w-0 flex-1 space-y-1">
              <Link
                href={`/watch/${item.id}`}
                className="block text-sm font-medium leading-snug truncate hover:underline"
              >
                {item.title}
              </Link>
              <p className="text-xs text-ink-secondary truncate">
                {item.subjectName}
                {item.topicName ? ` · ${item.topicName}` : ""}
              </p>
              <p className="text-xs text-ink-muted">
                {kind === "continue" && item.positionSeconds !== undefined
                  ? `Resume at ${formatDuration(item.positionSeconds)} / ${formatDuration(
                      item.durationSeconds
                    )}`
                  : kind === "upcoming" && item.due
                  ? `Scheduled ${formatShortDate(item.due)}`
                  : kind === "uploads"
                  ? `${formatDuration(item.durationSeconds)} · ${item.publicationState ?? "published"}`
                  : `${item.uploaderName} · ${formatDuration(item.durationSeconds)}`}
              </p>
            </div>

            {kind === "saved" && (
              <button
                type="button"
                onClick={() => void handleRemoveBookmark(item.id)}
                aria-label={`Remove ${item.title} from saved`}
                className="p-2 text-ink-muted hover:text-ink-primary cursor-pointer"
              >
                <BookmarkMinus className="w-4 h-4" />
              </button>
            )}

            {kind === "uploads" && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  aria-label={`Edit ${item.title}`}
                  className="p-2 text-ink-secondary hover:text-ink-primary cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(item.id)}
                  aria-label={`Delete ${item.title}`}
                  className="p-2 text-ink-muted hover:text-ink-primary cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="max-w-4xl mx-auto px-5 py-8 space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Library</h1>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar border-b border-line-subtle pb-2">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 px-3 py-1.5 text-sm rounded-md cursor-pointer ${
                active
                  ? "bg-surface-secondary text-ink-primary font-medium"
                  : "text-ink-secondary hover:text-ink-primary"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Subject & Topic Filters */}
      {subjects.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Filter by subject"
            value={subjectId}
            onChange={(e) => {
              setSubjectId(e.target.value);
              setTopicId("");
            }}
            className="h-9 px-2.5 text-xs bg-surface-primary border border-line-strong rounded-md"
          >
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>

          {visibleTopics.length > 0 && (
            <select
              aria-label="Filter by topic"
              value={topicId}
              onChange={(e) => setTopicId(e.target.value)}
              className="h-9 px-2.5 text-xs bg-surface-primary border border-line-strong rounded-md"
            >
              <option value="">All topics</option>
              {visibleTopics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Active Tab Content */}
      {tab === "saved" && renderVideoList(filteredSaved, "No saved videos.", "saved")}
      {tab === "continue" &&
        renderVideoList(filteredContinue, "No partially watched videos.", "continue")}
      {tab === "upcoming" &&
        renderVideoList(filteredUpcoming, "No upcoming reviews.", "upcoming")}
      {tab === "watched" &&
        renderVideoList(filteredWatched, "No watched videos yet.", "watched")}
      {tab === "uploads" && (
        <div className="space-y-4">
          {renderVideoList(filteredUploads, "Upload your first video.", "uploads")}
        </div>
      )}
      {tab === "history" && (
        <div>
          {filteredHistory.length === 0 ? (
            <p className="py-12 text-sm text-ink-secondary">No review history yet.</p>
          ) : (
            <div className="divide-y divide-line-subtle border-y border-line-subtle">
              {filteredHistory.map((ev) => (
                <div key={ev.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <Link
                      href={`/watch/${ev.videoId}`}
                      className="block text-sm font-medium truncate hover:underline"
                    >
                      {ev.videoTitle}
                    </Link>
                    <p className="text-xs text-ink-muted">
                      {ev.subjectName} · {formatShortDate(ev.reviewedAt)}
                    </p>
                  </div>
                  <span className="text-xs font-medium px-2.5 py-1 border border-line-strong rounded shrink-0">
                    {RATING_LABELS[ev.rating] ?? "Reviewed"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Upload Modal */}
      {editingUpload && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-end md:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Edit video"
        >
          <div className="w-full md:max-w-md bg-surface-primary text-ink-primary border-t md:border border-line-strong md:rounded-md p-5 space-y-4 safe-pb">
            <h2 className="text-base font-semibold">Edit video</h2>
            <div>
              <label htmlFor="edit-video-title" className="block text-xs font-medium mb-1">
                Title
              </label>
              <input
                id="edit-video-title"
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-surface-primary border border-line-strong rounded-md"
              />
            </div>
            <div>
              <label htmlFor="edit-video-desc" className="block text-xs font-medium mb-1">
                Description
              </label>
              <textarea
                id="edit-video-desc"
                rows={3}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full p-2.5 text-sm bg-surface-primary border border-line-strong rounded-md"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-video-subj" className="block text-xs font-medium mb-1">
                  Subject
                </label>
                <select
                  id="edit-video-subj"
                  value={editSubjectId}
                  onChange={(e) => {
                    setEditSubjectId(e.target.value);
                    setEditTopicId("");
                  }}
                  className="w-full h-10 px-2.5 text-sm bg-surface-primary border border-line-strong rounded-md"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="edit-video-topic" className="block text-xs font-medium mb-1">
                  Topic
                </label>
                <select
                  id="edit-video-topic"
                  value={editTopicId}
                  onChange={(e) => setEditTopicId(e.target.value)}
                  className="w-full h-10 px-2.5 text-sm bg-surface-primary border border-line-strong rounded-md"
                >
                  <option value="">None</option>
                  {editTopics.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingUpload(null)}
                className="px-4 py-2 text-sm border border-line-strong rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={editSaving}
                onClick={() => void saveEdit()}
                className="btn-primary px-4 py-2 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
              >
                {editSaving ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteId && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-end md:items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm deletion"
        >
          <div className="w-full md:max-w-sm bg-surface-primary text-ink-primary border-t md:border border-line-strong md:rounded-md p-5 space-y-4 safe-pb">
            <h2 className="text-base font-semibold">Delete video</h2>
            <p className="text-sm text-ink-secondary">
              This permanently removes the video and its media files.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="px-4 py-2 text-sm border border-line-strong rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void handleDeleteUpload(confirmDeleteId)}
                className="btn-primary px-4 py-2 text-sm font-medium rounded-md disabled:opacity-50 cursor-pointer"
              >
                {deleteBusy ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
