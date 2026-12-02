import type { FeedMode } from "@/types/domain";

export interface RecommenderCandidate {
  videoId: string;
  subjectId: string;
  semester: number | null;
  createdAt: string;
  learningState: {
    state: number;
    due: string;
    stability: number;
    difficulty: number;
    scheduledDays: number;
    reps: number;
    lapses: number;
    lastReview: string | null;
  } | null;
  watchProgress: {
    positionSeconds: number;
    watchedSeconds: number;
    completed: boolean;
    lastWatchedAt: string;
  } | null;
}

export interface RecommenderContext {
  mode: FeedMode;
  now: Date;
  preferredSubjectIds: string[];
  userSemester: number | null;
  dailyNewLimit: number;
  newConceptsStartedToday: number;
  excludeVideoIds?: Set<string>;
  recentCooldownMinutes?: number;
  limit?: number;
  recycle?: boolean;
}

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

function isInCooldown(
  lastReviewIso: string | null | undefined,
  nowMs: number,
  cooldownMinutes: number
): boolean {
  if (!lastReviewIso) return false;
  const lastMs = new Date(lastReviewIso).getTime();
  return nowMs - lastMs < cooldownMinutes * MS_PER_MINUTE;
}

function scoreDueReview(candidate: RecommenderCandidate, nowMs: number, preferredSet: Set<string>): number {
  const ls = candidate.learningState!;
  const dueMs = new Date(ls.due).getTime();
  const overdueDays = Math.max(0, (nowMs - dueMs) / MS_PER_DAY);
  const intervalBase = Math.max(ls.scheduledDays, 0.25);
  const overdueRatio = overdueDays / intervalBase;

  // Higher score = higher urgency, capped to avoid starving other reviews
  let score = Math.min(overdueRatio, 12) * 10;

  // Concepts with lapses return sooner, balanced against anti-repetition
  score += Math.min(ls.lapses, 6) * 2.5;

  // Short-term relearning gets moderate boost once outside cooldown
  if (ls.state === 1 || ls.state === 3) {
    score += 4;
  }

  if (preferredSet.has(candidate.subjectId)) {
    score += 1.5;
  }

  return score;
}

function scoreNewVideo(
  candidate: RecommenderCandidate,
  nowMs: number,
  preferredSet: Set<string>,
  userSemester: number | null
): number {
  let score = 0;

  if (preferredSet.has(candidate.subjectId)) {
    score += 20;
  }
  if (userSemester !== null && candidate.semester === userSemester) {
    score += 8;
  }

  // Partially watched unassessed video should surface cleanly so the user can finish and assess it
  if (candidate.watchProgress && candidate.watchProgress.watchedSeconds > 5 && !candidate.watchProgress.completed) {
    score += 10;
  }

  const ageDays = Math.max(0, (nowMs - new Date(candidate.createdAt).getTime()) / MS_PER_DAY);
  score += Math.max(0, 6 - Math.min(ageDays, 6));

  return score;
}

/**
 * Ranks and interleaves candidate videos for a given feed mode without exposing
 * internal weights or algorithm scores to the presentation layer.
 */
export function selectFeedCandidates<T extends RecommenderCandidate>(
  candidates: T[],
  ctx: RecommenderContext
): T[] {
  const nowMs = ctx.now.getTime();
  const cooldownMinutes = ctx.recentCooldownMinutes ?? 15;
  const limit = ctx.limit ?? 15;
  const preferredSet = new Set(ctx.preferredSubjectIds);
  const excludeSet = ctx.excludeVideoIds ?? new Set<string>();

  let filtered = candidates.filter((c) => !excludeSet.has(c.videoId));
  if (ctx.recycle && filtered.length === 0 && candidates.length > 0) {
    filtered = candidates;
  }

  const dueQueue: T[] = [];
  const cooldownDueQueue: T[] = [];
  const newQueue: T[] = [];
  const futureReviewedQueue: T[] = [];

  for (const item of filtered) {
    if (!item.learningState) {
      newQueue.push(item);
      continue;
    }

    const dueMs = new Date(item.learningState.due).getTime();
    if (dueMs <= nowMs) {
      if (isInCooldown(item.learningState.lastReview, nowMs, cooldownMinutes)) {
        cooldownDueQueue.push(item);
      } else {
        dueQueue.push(item);
      }
    } else {
      futureReviewedQueue.push(item);
    }
  }

  dueQueue.sort(
    (a, b) => scoreDueReview(b, nowMs, preferredSet) - scoreDueReview(a, nowMs, preferredSet)
  );
  cooldownDueQueue.sort(
    (a, b) =>
      new Date(a.learningState!.lastReview!).getTime() -
      new Date(b.learningState!.lastReview!).getTime()
  );
  newQueue.sort(
    (a, b) =>
      scoreNewVideo(b, nowMs, preferredSet, ctx.userSemester) -
      scoreNewVideo(a, nowMs, preferredSet, ctx.userSemester)
  );

  // When recycling after all unique videos have been seen, prioritize:
  // 1) concepts due or needing recall (soonest due / lowest stability / most lapses)
  // 2) oldest watched/reviewed or oldest uploaded videos
  if (ctx.recycle) {
    const recallOrdered = [...futureReviewedQueue].sort((a, b) => {
      const aDue = new Date(a.learningState!.due).getTime();
      const bDue = new Date(b.learningState!.due).getTime();
      if (aDue !== bDue) return aDue - bDue;
      const aLast = a.learningState?.lastReview
        ? new Date(a.learningState.lastReview).getTime()
        : 0;
      const bLast = b.learningState?.lastReview
        ? new Date(b.learningState.lastReview).getTime()
        : 0;
      return aLast - bLast;
    });

    const oldestUnassessed = [...newQueue].sort((a, b) => {
      const aTime = a.watchProgress?.lastWatchedAt
        ? new Date(a.watchProgress.lastWatchedAt).getTime()
        : new Date(a.createdAt).getTime();
      const bTime = b.watchProgress?.lastWatchedAt
        ? new Date(b.watchProgress.lastWatchedAt).getTime()
        : new Date(b.createdAt).getTime();
      return aTime - bTime;
    });

    const recycled =
      ctx.mode === "review"
        ? [...dueQueue, ...cooldownDueQueue, ...recallOrdered]
        : ctx.mode === "new"
        ? [...oldestUnassessed]
        : [...dueQueue, ...recallOrdered, ...oldestUnassessed, ...cooldownDueQueue];

    return recycled.slice(0, limit);
  }

  if (ctx.mode === "review") {
    const combined = dueQueue.length > 0 ? dueQueue : cooldownDueQueue;
    return combined.slice(0, limit);
  }

  if (ctx.mode === "new") {
    return newQueue.slice(0, limit);
  }

  // 'for-you': balanced interleave of due reviews + new concepts respecting dailyNewLimit
  const remainingNewBudget = Math.max(0, ctx.dailyNewLimit - ctx.newConceptsStartedToday);
  const maxNewInBatch = remainingNewBudget > 0 ? Math.min(remainingNewBudget, Math.ceil(limit * 0.45)) : 0;

  const result: T[] = [];
  let dueIdx = 0;
  let newIdx = 0;
  let newIncluded = 0;

  // Interleave: up to 2 due concepts, then 1 new concept (while within budget)
  while (result.length < limit && (dueIdx < dueQueue.length || (newIdx < newQueue.length && newIncluded < maxNewInBatch))) {
    for (let k = 0; k < 2 && result.length < limit && dueIdx < dueQueue.length; k++) {
      const nextDue = dueQueue[dueIdx++];
      if (nextDue) result.push(nextDue);
    }
    if (result.length < limit && newIdx < newQueue.length && newIncluded < maxNewInBatch) {
      const nextNew = newQueue[newIdx++];
      if (nextNew) {
        result.push(nextNew);
        newIncluded++;
      }
    }
  }

  // If still room and new budget remains, fill from remaining new videos
  while (result.length < limit && newIdx < newQueue.length && newIncluded < remainingNewBudget) {
    const nextNew = newQueue[newIdx++];
    if (nextNew) {
      result.push(nextNew);
      newIncluded++;
    }
  }

  // If user has exhausted due reviews and still wants to keep browsing, allow unassessed exploration
  // rather than leaving an empty feed when new content exists
  while (result.length < limit && newIdx < newQueue.length) {
    const nextNew = newQueue[newIdx++];
    if (nextNew) result.push(nextNew);
  }

  // Finally, if still below limit, append non-due previously reviewed videos ordered furthest from last review
  if (result.length < limit && futureReviewedQueue.length > 0) {
    futureReviewedQueue.sort((a, b) => {
      const aTime = a.learningState?.lastReview ? new Date(a.learningState.lastReview).getTime() : 0;
      const bTime = b.learningState?.lastReview ? new Date(b.learningState.lastReview).getTime() : 0;
      return aTime - bTime;
    });
    for (const item of futureReviewedQueue) {
      if (result.length >= limit) break;
      result.push(item);
    }
  }

  return result;
}
