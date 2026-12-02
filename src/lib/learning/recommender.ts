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
  randomFn?: () => number;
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

function scoreDueReview(
  candidate: RecommenderCandidate,
  nowMs: number,
  preferredSet: Set<string>,
  randomFn: () => number
): number {
  const ls = candidate.learningState!;
  const dueMs = new Date(ls.due).getTime();
  const overdueDays = Math.max(0, (nowMs - dueMs) / MS_PER_DAY);
  const intervalBase = Math.max(ls.scheduledDays, 0.25);
  const overdueRatio = overdueDays / intervalBase;

  // Higher score = higher urgency, capped to avoid starving other reviews
  let score = Math.min(overdueRatio, 12) * 10;

  // Concepts with lapses / low stability return sooner
  score += Math.min(ls.lapses, 6) * 3;
  score += Math.max(0, 6 - Math.min(ls.stability, 6));

  // Short-term relearning gets moderate boost once outside cooldown
  if (ls.state === 1 || ls.state === 3) {
    score += 4;
  }

  if (preferredSet.has(candidate.subjectId)) {
    score += 1.5;
  }

  // Light tie-break jitter so equal-urgency due items rotate across sessions
  score += randomFn() * 2;

  return score;
}

function scoreRecallNeed(
  candidate: RecommenderCandidate,
  nowMs: number,
  randomFn: () => number
): number {
  const ls = candidate.learningState!;
  const daysUntilDue = Math.max(0, (new Date(ls.due).getTime() - nowMs) / MS_PER_DAY);
  // Higher score = weaker memory / more urgent to remember
  return (
    Math.min(ls.lapses, 8) * 8 +
    Math.max(0, 12 - Math.min(ls.stability, 12)) * 1.5 +
    Math.min(ls.difficulty, 10) * 0.5 -
    Math.min(daysUntilDue, 30) * 1.5 +
    randomFn() * 3
  );
}

function scoreNewVideo(
  candidate: RecommenderCandidate,
  preferredSet: Set<string>,
  userSemester: number | null,
  hasEnoughHistory: boolean,
  randomFn: () => number
): number {
  let score = 0;

  if (preferredSet.has(candidate.subjectId)) {
    score += hasEnoughHistory ? 16 : 8;
  }
  if (userSemester !== null && candidate.semester === userSemester) {
    score += hasEnoughHistory ? 6 : 3;
  }

  // Partially watched unassessed video still needs recall/completion
  if (candidate.watchProgress && candidate.watchProgress.watchedSeconds > 5 && !candidate.watchProgress.completed) {
    score += 8;
  }

  // Shuffle within priority tiers (and broadly when learning history is sparse)
  score += randomFn() * (hasEnoughHistory ? 14 : 28);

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
  const randomFn = ctx.randomFn ?? Math.random;

  const reviewedCount = candidates.filter((c) => c.learningState !== null).length;
  const hasEnoughHistory = reviewedCount >= 3;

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

  const dueScores = new Map(
    dueQueue.map((item) => [item, scoreDueReview(item, nowMs, preferredSet, randomFn)])
  );
  dueQueue.sort((a, b) => (dueScores.get(b) ?? 0) - (dueScores.get(a) ?? 0));

  cooldownDueQueue.sort(
    (a, b) =>
      new Date(a.learningState!.lastReview!).getTime() -
      new Date(b.learningState!.lastReview!).getTime()
  );

  const newScores = new Map(
    newQueue.map((item) => [
      item,
      scoreNewVideo(item, preferredSet, ctx.userSemester, hasEnoughHistory, randomFn),
    ])
  );
  newQueue.sort((a, b) => (newScores.get(b) ?? 0) - (newScores.get(a) ?? 0));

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

  // Finally, if still below limit, append non-due previously reviewed videos ordered by recall need
  if (result.length < limit && futureReviewedQueue.length > 0) {
    const recallScores = new Map(
      futureReviewedQueue.map((item) => [item, scoreRecallNeed(item, nowMs, randomFn)])
    );
    futureReviewedQueue.sort(
      (a, b) => (recallScores.get(b) ?? 0) - (recallScores.get(a) ?? 0)
    );
    for (const item of futureReviewedQueue) {
      if (result.length >= limit) break;
      result.push(item);
    }
  }

  return result;
}
