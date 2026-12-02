"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Send, Trash2, X } from "lucide-react";
import type { VideoCommentItem } from "@/app/api/videos/[id]/comments/route";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return (parts[0]?.slice(0, 2) ?? "S").toUpperCase();
  return `${parts[0]?.[0] ?? ""}${parts[parts.length - 1]?.[0] ?? ""}`.toUpperCase();
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function CommentsSheet({
  videoId,
  videoTitle,
  onClose,
}: {
  videoId: string;
  videoTitle: string;
  onClose: () => void;
}) {
  const [comments, setComments] = useState<VideoCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [replyTarget, setReplyTarget] = useState<{ id: string; authorName: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/videos/${videoId}/comments`)
      .then(async (res) => {
        const data = (await res.json()) as {
          comments?: VideoCommentItem[];
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Unable to load comments.");
        }
        if (active) {
          setComments(data.comments ?? []);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Unable to load comments.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [videoId]);

  const { topLevel, repliesByParent } = useMemo(() => {
    const roots: VideoCommentItem[] = [];
    const replies = new Map<string, VideoCommentItem[]>();
    for (const c of comments) {
      if (!c.parentId) {
        roots.push(c);
      } else {
        const list = replies.get(c.parentId) ?? [];
        list.push(c);
        replies.set(c.parentId, list);
      }
    }
    return { topLevel: roots, repliesByParent: replies };
  }, [comments]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || submitting) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/videos/${videoId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: text,
          parentId: replyTarget?.id ?? null,
        }),
      });
      const data = (await res.json()) as {
        comment?: VideoCommentItem;
        error?: string;
      };
      if (!res.ok || !data.comment) {
        throw new Error(data.error || "Unable to post comment.");
      }
      setComments((prev) => [...prev, data.comment!]);
      setDraft("");
      setReplyTarget(null);
      setTimeout(() => listEndRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to post comment.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (commentId: string) => {
    const previous = comments;
    setComments((prev) =>
      prev.filter((c) => c.id !== commentId && c.parentId !== commentId)
    );
    try {
      const res = await fetch(
        `/api/videos/${videoId}/comments?commentId=${encodeURIComponent(commentId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        setComments(previous);
      }
    } catch {
      setComments(previous);
    }
  };

  const startReply = (comment: VideoCommentItem) => {
    const targetId = comment.parentId ?? comment.id;
    setReplyTarget({ id: targetId, authorName: comment.authorName });
    if (!draft.startsWith(`@${comment.authorName} `) && comment.parentId) {
      setDraft(`@${comment.authorName} `);
    }
    inputRef.current?.focus();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-end md:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Comments"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full md:max-w-md bg-surface-primary text-ink-primary border-t md:border border-line-strong rounded-t-lg md:rounded-md flex flex-col max-h-[80dvh] h-[72dvh] md:h-[560px]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line-subtle shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Comments</h2>
            <p className="text-xs text-ink-muted truncate">{videoTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            className="p-1.5 text-ink-secondary hover:text-ink-primary cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Comments List */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
          {loading ? (
            <div className="space-y-3 animate-pulse py-4">
              <div className="h-4 w-1/3 bg-surface-secondary rounded" />
              <div className="h-10 w-full bg-surface-secondary rounded" />
              <div className="h-4 w-1/4 bg-surface-secondary rounded" />
              <div className="h-10 w-5/6 bg-surface-secondary rounded" />
            </div>
          ) : error && topLevel.length === 0 ? (
            <p className="py-12 text-center text-sm text-ink-secondary">
              Unable to load comments.
            </p>
          ) : topLevel.length === 0 ? (
            <p className="py-12 text-center text-sm text-ink-secondary">
              No comments yet.
            </p>
          ) : (
            topLevel.map((comment) => {
              const replies = repliesByParent.get(comment.id) ?? [];
              return (
                <div key={comment.id} className="space-y-2.5">
                  <CommentRow
                    comment={comment}
                    onReply={() => startReply(comment)}
                    onDelete={() => void handleDelete(comment.id)}
                  />

                  {replies.length > 0 && (
                    <div className="ml-4 pl-3 border-l border-line-subtle space-y-2.5">
                      {replies.map((reply) => (
                        <CommentRow
                          key={reply.id}
                          comment={reply}
                          onReply={() => startReply(reply)}
                          onDelete={() => void handleDelete(reply.id)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={listEndRef} />
        </div>

        {/* Composer */}
        <div className="border-t border-line-subtle px-4 py-3 safe-pb shrink-0 bg-surface-primary">
          {error && (
            <p className="text-xs text-ink-primary border-l-2 border-line-strong pl-2 mb-2">
              {error}
            </p>
          )}
          {replyTarget && (
            <div className="flex items-center justify-between text-xs text-ink-secondary mb-2">
              <span>Replying to {replyTarget.authorName}</span>
              <button
                type="button"
                onClick={() => setReplyTarget(null)}
                className="underline cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="text"
              maxLength={2000}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={replyTarget ? "Write a reply..." : "Add a comment..."}
              aria-label={replyTarget ? "Write a reply" : "Add a comment"}
              className="flex-1 h-10 px-3 text-sm bg-surface-secondary border border-line-strong rounded-md text-ink-primary placeholder:text-ink-muted"
            />
            <button
              type="submit"
              disabled={!draft.trim() || submitting}
              aria-label="Send comment"
              className="btn-primary h-10 w-10 flex items-center justify-center rounded-md disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function CommentRow({
  comment,
  onReply,
  onDelete,
}: {
  comment: VideoCommentItem;
  onReply: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-7 h-7 rounded-full border border-line-strong bg-surface-secondary flex items-center justify-center text-[11px] font-medium shrink-0 mt-0.5">
        {getInitials(comment.authorName)}
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-medium truncate">{comment.authorName}</span>
            <span className="text-[11px] text-ink-muted shrink-0">
              {formatRelativeTime(comment.createdAt)}
            </span>
          </div>
          {comment.canDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="Delete comment"
              className="p-1 text-ink-muted hover:text-ink-primary cursor-pointer shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <p className="text-sm leading-snug break-words text-ink-primary">{comment.body}</p>
        <button
          type="button"
          onClick={onReply}
          className="text-[11px] text-ink-secondary hover:text-ink-primary font-medium cursor-pointer"
        >
          Reply
        </button>
      </div>
    </div>
  );
}
