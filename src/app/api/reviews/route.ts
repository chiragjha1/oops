import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { computeReviewTransition, type StoredLearningState } from "@/lib/learning/scheduler";
import type { LearningStateRow } from "@/types/domain";
import type { RecallGrade } from "@/types/domain";

function rowToStoredState(row: LearningStateRow): StoredLearningState {
  return {
    state: row.state,
    scheduleStatus: row.schedule_status,
    due: row.due,
    stability: row.stability,
    difficulty: row.difficulty,
    elapsedDays: row.elapsed_days,
    scheduledDays: row.scheduled_days,
    learningSteps: row.learning_steps,
    reps: row.reps,
    lapses: row.lapses,
    lastReview: row.last_review,
  };
}

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    videoId?: string;
    recallQuestionId?: string | null;
    rating?: number;
    idempotencyKey?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const videoId = body.videoId?.trim();
  const recallQuestionId = body.recallQuestionId?.trim() || null;
  const rating = body.rating as RecallGrade;
  const idempotencyKey = body.idempotencyKey?.trim();

  if (!videoId || !idempotencyKey || ![1, 2, 3, 4].includes(rating)) {
    return NextResponse.json({ error: "Missing or invalid review fields" }, { status: 400 });
  }

  // Verify video is accessible and check content_version
  const { data: video, error: videoError } = await supabase
    .from("videos")
    .select("id, content_version")
    .eq("id", videoId)
    .maybeSingle();

  if (videoError || !video) {
    return NextResponse.json({ error: "Video not found" }, { status: 404 });
  }

  const now = new Date();

  // Load current state for the target (question-level or video-level)
  const targetQuery = supabase
    .from("user_learning_state")
    .select("*")
    .eq("user_id", user.id)
    .eq("video_id", videoId);

  const { data: existingRow } = recallQuestionId
    ? await targetQuery.eq("recall_question_id", recallQuestionId).maybeSingle()
    : await targetQuery.is("recall_question_id", null).maybeSingle();

  const transition = await computeReviewTransition({
    currentState: existingRow ? rowToStoredState(existingRow) : null,
    rating,
    now,
    cardId: recallQuestionId ?? videoId,
  });

  const { data: commitResult, error: commitError } = await supabase.rpc(
    "commit_review_event",
    {
      p_idempotency_key: idempotencyKey,
      p_video_id: videoId,
      p_recall_question_id: recallQuestionId,
      p_rating: rating,
      p_previous_state: transition.previousStateJson,
      p_updated_state: transition.updatedStateJson,
      p_state: transition.nextState.state,
      p_schedule_status: transition.nextState.scheduleStatus,
      p_due: transition.nextState.due,
      p_stability: transition.nextState.stability,
      p_difficulty: transition.nextState.difficulty,
      p_elapsed_days: transition.nextState.elapsedDays,
      p_scheduled_days: transition.nextState.scheduledDays,
      p_learning_steps: transition.nextState.learningSteps,
      p_reps: transition.nextState.reps,
      p_lapses: transition.nextState.lapses,
      p_last_review: transition.nextState.lastReview ?? now.toISOString(),
      p_content_version_seen: video.content_version,
    }
  );

  if (commitError) {
    return NextResponse.json({ error: commitError.message }, { status: 500 });
  }

  // When a specific recall question was assessed, synchronize the parent video schedule as well
  // so feed resurfacing accurately reflects per-question recall performance.
  let videoStatePayload = commitResult;
  if (recallQuestionId) {
    const { data: parentRow } = await supabase
      .from("user_learning_state")
      .select("*")
      .eq("user_id", user.id)
      .eq("video_id", videoId)
      .is("recall_question_id", null)
      .maybeSingle();

    const parentTransition = await computeReviewTransition({
      currentState: parentRow ? rowToStoredState(parentRow) : null,
      rating,
      now,
      cardId: videoId,
    });

    const { data: parentCommit } = await supabase.rpc("commit_review_event", {
      p_idempotency_key: `${idempotencyKey}:video`,
      p_video_id: videoId,
      p_recall_question_id: null,
      p_rating: rating,
      p_previous_state: parentTransition.previousStateJson,
      p_updated_state: parentTransition.updatedStateJson,
      p_state: parentTransition.nextState.state,
      p_schedule_status: parentTransition.nextState.scheduleStatus,
      p_due: parentTransition.nextState.due,
      p_stability: parentTransition.nextState.stability,
      p_difficulty: parentTransition.nextState.difficulty,
      p_elapsed_days: parentTransition.nextState.elapsedDays,
      p_scheduled_days: parentTransition.nextState.scheduledDays,
      p_learning_steps: parentTransition.nextState.learningSteps,
      p_reps: parentTransition.nextState.reps,
      p_lapses: parentTransition.nextState.lapses,
      p_last_review: parentTransition.nextState.lastReview ?? now.toISOString(),
      p_content_version_seen: video.content_version,
    });
    if (parentCommit) {
      videoStatePayload = parentCommit;
    }
  }

  return NextResponse.json({
    ok: true,
    result: videoStatePayload,
  });
}
