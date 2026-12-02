"use client";

import { useState } from "react";
import { X, Eye, Play } from "lucide-react";
import type { FeedVideoItem, RecallGrade } from "@/types/domain";
import { formatDuration } from "@/lib/videos/validation";

const GRADES: ReadonlyArray<{ grade: RecallGrade; label: string }> = [
  { grade: 1, label: "Again" },
  { grade: 2, label: "Hard" },
  { grade: 3, label: "Good" },
  { grade: 4, label: "Easy" },
];

export function RecallPanel({
  video,
  mode,
  onClose,
  onWatchVideo,
  onJumpToTimestamp,
  onSubmitted,
}: {
  video: FeedVideoItem;
  mode: "gate" | "sheet";
  onClose?: () => void;
  onWatchVideo?: () => void;
  onJumpToTimestamp?: (seconds: number) => void;
  onSubmitted: () => void;
}) {
  const questions = video.recallQuestions;
  const hasQuestions = questions.length > 0;

  const [questionIndex, setQuestionIndex] = useState(0);
  const [answerVisible, setAnswerVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Keep one idempotency key per question/assessment attempt so retries are safe
  const [attemptKeys, setAttemptKeys] = useState<Record<number, string>>({});

  const currentQuestion = hasQuestions ? questions[questionIndex] : undefined;

  const getIdempotencyKey = (idx: number) => {
    const existing = attemptKeys[idx];
    if (existing) return existing;
    const generated = crypto.randomUUID();
    setAttemptKeys((prev) => ({ ...prev, [idx]: generated }));
    return generated;
  };

  const handleRate = async (grade: RecallGrade) => {
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    try {
      const idempotencyKey = getIdempotencyKey(questionIndex);
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoId: video.id,
          recallQuestionId: currentQuestion?.id ?? null,
          rating: grade,
          idempotencyKey,
        }),
      });

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Unable to save review.");
      }

      if (hasQuestions && questionIndex + 1 < questions.length) {
        setQuestionIndex((prev) => prev + 1);
        setAnswerVisible(false);
      } else {
        onSubmitted();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save review.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className={
        mode === "gate"
          ? "absolute inset-0 z-20 bg-black/92 text-white flex flex-col justify-between p-5"
          : "fixed inset-x-0 bottom-0 md:inset-0 md:flex md:items-center md:justify-center z-50 bg-black/60"
      }
      role="dialog"
      aria-modal="true"
      aria-label="Concept recall"
    >
      <div
        className={
          mode === "gate"
            ? "flex flex-col h-full justify-between"
            : "w-full md:max-w-md bg-surface-primary text-ink-primary border-t md:border border-line-strong md:rounded-md p-5 safe-pb max-h-[85dvh] overflow-y-auto"
        }
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs opacity-70 truncate">
              {video.subjectName}
              {video.topicName ? ` · ${video.topicName}` : ""}
            </p>
            <h2 className="text-base font-semibold leading-snug mt-0.5">{video.title}</h2>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close recall"
              className="p-2 -mr-2 opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="my-6 space-y-4">
          {currentQuestion ? (
            <>
              {questions.length > 1 && (
                <div className="text-xs opacity-60">
                  {questionIndex + 1} / {questions.length}
                </div>
              )}
              <p className="text-base font-medium leading-relaxed">{currentQuestion.question}</p>

              {answerVisible ? (
                <div className="pt-3 border-t border-white/15 dark:border-neutral-800 space-y-3">
                  <p className="text-sm leading-relaxed opacity-90">{currentQuestion.answer}</p>
                  {currentQuestion.timestampSeconds !== null && onJumpToTimestamp && (
                    <button
                      type="button"
                      onClick={() => onJumpToTimestamp(currentQuestion.timestampSeconds!)}
                      className="inline-flex items-center gap-1.5 text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Watch from {formatDuration(currentQuestion.timestampSeconds)}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setAnswerVisible(true)}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-md cursor-pointer ${
                      mode === "gate"
                        ? "bg-white text-black"
                        : "btn-primary"
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    Reveal answer
                  </button>
                  {onWatchVideo && (
                    <button
                      type="button"
                      onClick={onWatchVideo}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border rounded-md cursor-pointer ${
                        mode === "gate"
                          ? "border-white/30 text-white hover:bg-white/10"
                          : "border-line-strong text-ink-primary hover:bg-surface-secondary"
                      }`}
                    >
                      <Play className="w-4 h-4" />
                      Watch video
                    </button>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <p className="text-base font-medium">Can you recall the concept?</p>
              {onWatchVideo && (
                <button
                  type="button"
                  onClick={onWatchVideo}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium border rounded-md cursor-pointer ${
                    mode === "gate"
                      ? "border-white/30 text-white hover:bg-white/10"
                      : "border-line-strong text-ink-primary hover:bg-surface-secondary"
                  }`}
                >
                  <Play className="w-4 h-4" />
                  Watch video
                </button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          {error && <p className="text-xs border-l-2 border-current pl-2.5">{error}</p>}

          {(!currentQuestion || answerVisible) && (
            <div className="grid grid-cols-4 gap-2">
              {GRADES.map((item) => (
                <button
                  key={item.grade}
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleRate(item.grade)}
                  className={`h-11 text-sm font-medium border rounded-md disabled:opacity-50 cursor-pointer ${
                    mode === "gate"
                      ? "border-white/25 bg-white/10 text-white hover:bg-white hover:text-black"
                      : "border-line-strong bg-surface-secondary text-ink-primary hover:bg-ink-primary hover:text-surface-primary"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
