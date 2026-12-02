import { describe, expect, it } from "vitest";
import { selectFeedCandidates, type RecommenderCandidate } from "../recommender";

function makeCandidate(
  overrides: Partial<RecommenderCandidate> & { videoId: string }
): RecommenderCandidate {
  return {
    subjectId: "subj-os",
    semester: 4,
    createdAt: "2026-01-01T00:00:00Z",
    learningState: null,
    watchProgress: null,
    ...overrides,
  };
}

describe("Feed recommender", () => {
  it("prioritizes overdue reviews without looping recently reviewed concepts", () => {
    const now = new Date("2026-02-15T12:00:00Z");

    const candidates: RecommenderCandidate[] = [
      makeCandidate({
        videoId: "recent-again",
        learningState: {
          state: 1,
          due: "2026-02-15T11:55:00Z",
          stability: 0.5,
          difficulty: 7,
          scheduledDays: 0,
          reps: 2,
          lapses: 1,
          lastReview: "2026-02-15T11:52:00Z", // 8 minutes ago -> inside 15m cooldown
        },
      }),
      makeCandidate({
        videoId: "overdue-3-days",
        learningState: {
          state: 2,
          due: "2026-02-12T12:00:00Z", // 3 days overdue
          stability: 2,
          difficulty: 5,
          scheduledDays: 1,
          reps: 2,
          lapses: 0,
          lastReview: "2026-02-11T12:00:00Z",
        },
      }),
      makeCandidate({
        videoId: "new-concept",
        subjectId: "subj-db",
      }),
    ];

    const reviewFeed = selectFeedCandidates(candidates, {
      mode: "review",
      now,
      preferredSubjectIds: [],
      userSemester: 4,
      dailyNewLimit: 10,
      newConceptsStartedToday: 0,
      recentCooldownMinutes: 15,
      limit: 10,
    });

    expect(reviewFeed.map((c) => c.videoId)).toEqual(["overdue-3-days"]);
  });

  it("interleaves due reviews and new concepts while respecting daily new limit", () => {
    const now = new Date("2026-02-15T12:00:00Z");

    const candidates: RecommenderCandidate[] = [
      makeCandidate({
        videoId: "due-1",
        learningState: {
          state: 2,
          due: "2026-02-15T08:00:00Z",
          stability: 3,
          difficulty: 4,
          scheduledDays: 1,
          reps: 2,
          lapses: 0,
          lastReview: "2026-02-14T08:00:00Z",
        },
      }),
      makeCandidate({
        videoId: "due-2",
        learningState: {
          state: 2,
          due: "2026-02-15T09:00:00Z",
          stability: 3,
          difficulty: 4,
          scheduledDays: 1,
          reps: 2,
          lapses: 0,
          lastReview: "2026-02-14T09:00:00Z",
        },
      }),
      makeCandidate({
        videoId: "new-pref",
        subjectId: "subj-os",
      }),
      makeCandidate({
        videoId: "new-other",
        subjectId: "subj-cn",
        semester: 6,
      }),
    ];

    const forYou = selectFeedCandidates(candidates, {
      mode: "for-you",
      now,
      preferredSubjectIds: ["subj-os"],
      userSemester: 4,
      dailyNewLimit: 10,
      newConceptsStartedToday: 0,
      limit: 10,
    });

    // Two due reviews first, then preferred new concept
    expect(forYou.slice(0, 3).map((c) => c.videoId)).toEqual(["due-1", "due-2", "new-pref"]);
  });

  it("treats watched but unassessed videos as new (not mastered)", () => {
    const now = new Date("2026-02-15T12:00:00Z");

    const candidates: RecommenderCandidate[] = [
      makeCandidate({
        videoId: "watched-unassessed",
        learningState: null,
        watchProgress: {
          positionSeconds: 180,
          watchedSeconds: 180,
          completed: true,
          lastWatchedAt: "2026-02-14T12:00:00Z",
        },
      }),
    ];

    const newOnly = selectFeedCandidates(candidates, {
      mode: "new",
      now,
      preferredSubjectIds: [],
      userSemester: 4,
      dailyNewLimit: 10,
      newConceptsStartedToday: 0,
    });

    expect(newOnly).toHaveLength(1);
    expect(newOnly[0]?.videoId).toBe("watched-unassessed");
  });

  it("recycles recall-priority and oldest concepts when all videos are finished", () => {
    const now = new Date("2026-02-15T12:00:00Z");

    const candidates: RecommenderCandidate[] = [
      makeCandidate({
        videoId: "newer-unassessed",
        createdAt: "2026-02-10T00:00:00Z",
      }),
      makeCandidate({
        videoId: "oldest-unassessed",
        createdAt: "2026-01-01T00:00:00Z",
      }),
      makeCandidate({
        videoId: "soonest-recall",
        learningState: {
          state: 2,
          due: "2026-02-16T12:00:00Z",
          stability: 2,
          difficulty: 6,
          scheduledDays: 1,
          reps: 2,
          lapses: 1,
          lastReview: "2026-02-15T08:00:00Z",
        },
      }),
      makeCandidate({
        videoId: "just-seen-tail",
        createdAt: "2026-02-14T00:00:00Z",
      }),
    ];

    const recycled = selectFeedCandidates(candidates, {
      mode: "for-you",
      now,
      preferredSubjectIds: [],
      userSemester: 4,
      dailyNewLimit: 10,
      newConceptsStartedToday: 0,
      excludeVideoIds: new Set(["just-seen-tail"]),
      recycle: true,
      limit: 10,
    });

    expect(recycled.map((c) => c.videoId)).toEqual([
      "soonest-recall",
      "oldest-unassessed",
      "newer-unassessed",
    ]);
  });

  it("shuffles feed order when insufficient learning data is available", () => {
    const now = new Date("2026-02-15T12:00:00Z");
    const candidates: RecommenderCandidate[] = [
      makeCandidate({ videoId: "v1" }),
      makeCandidate({ videoId: "v2" }),
      makeCandidate({ videoId: "v3" }),
    ];

    const seqA = [0.1, 0.5, 0.9];
    let idxA = 0;
    const runA = selectFeedCandidates(candidates, {
      mode: "for-you",
      now,
      preferredSubjectIds: [],
      userSemester: 4,
      dailyNewLimit: 10,
      newConceptsStartedToday: 0,
      randomFn: () => seqA[idxA++ % seqA.length] ?? 0,
    });

    const seqB = [0.9, 0.1, 0.5];
    let idxB = 0;
    const runB = selectFeedCandidates(candidates, {
      mode: "for-you",
      now,
      preferredSubjectIds: [],
      userSemester: 4,
      dailyNewLimit: 10,
      newConceptsStartedToday: 0,
      randomFn: () => seqB[idxB++ % seqB.length] ?? 0,
    });

    expect(runA.map((c) => c.videoId)).not.toEqual(runB.map((c) => c.videoId));
  });
});
