import { DefaultScheduler, Rating, type Grade } from "ts-fsrs";
import type { FsrsScheduleStatus, Json } from "@/types/database";
import type { RecallGrade } from "@/types/domain";

export interface StoredLearningState {
  state: number;
  scheduleStatus: FsrsScheduleStatus;
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReview: string | null;
}

export interface ComputedReviewTransition {
  previousStateJson: Json;
  updatedStateJson: Json;
  nextState: StoredLearningState;
}

type Fsrs6Scheduler = Awaited<ReturnType<typeof DefaultScheduler<"FSRS-6">>>;

let cachedProdScheduler: Promise<Fsrs6Scheduler> | null = null;
let cachedDeterministicScheduler: Promise<Fsrs6Scheduler> | null = null;

function getScheduler(enableFuzz: boolean): Promise<Fsrs6Scheduler> {
  if (enableFuzz) {
    if (!cachedProdScheduler) {
      cachedProdScheduler = DefaultScheduler({
        version: "FSRS-6",
        learningSteps: ["15m", "12h"],
        relearningSteps: ["15m"],
        enableFuzz: true,
        maximumInterval: 365,
      });
    }
    return cachedProdScheduler;
  }

  if (!cachedDeterministicScheduler) {
    cachedDeterministicScheduler = DefaultScheduler({
      version: "FSRS-6",
      learningSteps: ["15m", "12h"],
      relearningSteps: ["15m"],
      enableFuzz: false,
      maximumInterval: 365,
    });
  }
  return cachedDeterministicScheduler;
}

export function mapRecallGrade(rating: RecallGrade): Grade {
  switch (rating) {
    case 1:
      return Rating.Again;
    case 2:
      return Rating.Hard;
    case 3:
      return Rating.Good;
    case 4:
      return Rating.Easy;
  }
}

export function createInitialLearningState(now: Date): StoredLearningState {
  return {
    state: 0,
    scheduleStatus: "new",
    due: now.toISOString(),
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
  };
}

function toJsonSnapshot(s: StoredLearningState): Json {
  return {
    state: s.state,
    scheduleStatus: s.scheduleStatus,
    due: s.due,
    stability: s.stability,
    difficulty: s.difficulty,
    elapsedDays: s.elapsedDays,
    scheduledDays: s.scheduledDays,
    learningSteps: s.learningSteps,
    reps: s.reps,
    lapses: s.lapses,
    lastReview: s.lastReview,
  };
}

export async function computeReviewTransition(params: {
  currentState: StoredLearningState | null;
  rating: RecallGrade;
  now?: Date;
  cardId: string;
  enableFuzz?: boolean;
}): Promise<ComputedReviewTransition> {
  const now = params.now ?? new Date();
  const scheduler = await getScheduler(params.enableFuzz ?? true);
  const previous = params.currentState ?? createInitialLearningState(now);

  const cardInput =
    params.currentState === null
      ? scheduler.newCard({ now, cardId: params.cardId })
      : {
          cardId: params.cardId,
          stability: previous.stability,
          difficulty: previous.difficulty,
          state: previous.state as 0 | 1 | 2 | 3,
          scheduleStatus: previous.scheduleStatus,
          dueAt: new Date(previous.due),
          lastReviewAt: previous.lastReview ? new Date(previous.lastReview) : null,
          reps: previous.reps,
          lapses: previous.lapses,
          scheduledDays: previous.scheduledDays,
          learningStep: previous.learningSteps,
        };

  const grade = mapRecallGrade(params.rating);
  const result = scheduler.review({
    card: cardInput,
    grade,
    now,
  });

  const elapsedDays =
    previous.lastReview !== null
      ? Math.max(0, (now.getTime() - new Date(previous.lastReview).getTime()) / 86_400_000)
      : 0;

  const updated = result.card;
  const nextState: StoredLearningState = {
    state: updated.state,
    scheduleStatus: updated.scheduleStatus,
    due: updated.dueAt.toISOString(),
    stability: updated.stability,
    difficulty: updated.difficulty,
    elapsedDays,
    scheduledDays: updated.scheduledDays,
    learningSteps: updated.learningStep,
    reps: updated.reps,
    lapses: updated.lapses,
    lastReview: updated.lastReviewAt ? updated.lastReviewAt.toISOString() : now.toISOString(),
  };

  return {
    previousStateJson: toJsonSnapshot(previous),
    updatedStateJson: toJsonSnapshot(nextState),
    nextState,
  };
}
