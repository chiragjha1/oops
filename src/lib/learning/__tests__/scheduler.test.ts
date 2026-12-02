import { describe, expect, it } from "vitest";
import { computeReviewTransition } from "../scheduler";

describe("FSRS spaced repetition scheduler", () => {
  it("produces independent schedules for Easy vs Again on the same concept", async () => {
    const t0 = new Date("2026-01-10T10:00:00Z");

    const userAResult = await computeReviewTransition({
      currentState: null,
      rating: 4, // Easy
      now: t0,
      cardId: "video-tlb-userA",
      enableFuzz: false,
    });

    const userBResult = await computeReviewTransition({
      currentState: null,
      rating: 1, // Again
      now: t0,
      cardId: "video-tlb-userB",
      enableFuzz: false,
    });

    const userADue = new Date(userAResult.nextState.due).getTime();
    const userBDue = new Date(userBResult.nextState.due).getTime();

    expect(userADue).toBeGreaterThan(userBDue);
    expect(userADue - t0.getTime()).toBeGreaterThanOrEqual(86_400_000);
    expect(userBDue - t0.getTime()).toBeLessThanOrEqual(30 * 60_000);
  });

  it("expands intervals on repeated Good recalls and shortens on lapse", async () => {
    const day0 = new Date("2026-02-01T09:00:00Z");

    // Step 1: First Good -> 12h learning step
    const step1 = await computeReviewTransition({
      currentState: null,
      rating: 3,
      now: day0,
      cardId: "concept-1",
      enableFuzz: false,
    });
    expect(step1.nextState.reps).toBe(1);

    // Step 2: Second Good at due date -> graduates to days
    const t1 = new Date(step1.nextState.due);
    const step2 = await computeReviewTransition({
      currentState: step1.nextState,
      rating: 3,
      now: t1,
      cardId: "concept-1",
      enableFuzz: false,
    });
    const interval2Ms = new Date(step2.nextState.due).getTime() - t1.getTime();
    expect(interval2Ms).toBeGreaterThanOrEqual(86_400_000);

    // Step 3: Third Good at due date -> interval increases further
    const t2 = new Date(step2.nextState.due);
    const step3 = await computeReviewTransition({
      currentState: step2.nextState,
      rating: 3,
      now: t2,
      cardId: "concept-1",
      enableFuzz: false,
    });
    const interval3Ms = new Date(step3.nextState.due).getTime() - t2.getTime();
    expect(interval3Ms).toBeGreaterThan(interval2Ms);

    // Step 4: Lapse (Again) -> resets to relearning with shorter interval & incremented lapses
    const t3 = new Date(step3.nextState.due);
    const lapsed = await computeReviewTransition({
      currentState: step3.nextState,
      rating: 1,
      now: t3,
      cardId: "concept-1",
      enableFuzz: false,
    });
    expect(lapsed.nextState.lapses).toBe(step3.nextState.lapses + 1);
    const lapsedMs = new Date(lapsed.nextState.due).getTime() - t3.getTime();
    expect(lapsedMs).toBeLessThan(interval2Ms);
  });
});
