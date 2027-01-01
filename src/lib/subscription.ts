import type { Observation } from "./predict.ts";

export const SUBSCRIPTION_TTL_MS = 5 * 60 * 60 * 1000;
// Mid-session lulls last under half an hour; a board left alone longer has finished its session.
export const SESSION_IDLE_MS = 30 * 60 * 1000;
/** A call predicted this close counts as "almost your turn", both in replies and for the heads-up. */
export const SOON_MS = 10 * 60 * 1000;

export type SubscriptionState = {
  targetNumber: number;
  createdAt: number;
  /** Taken for a number the board had already passed, so it counts only in the session after the next reset. */
  waitsForReset: boolean;
};

export type Outcome = "reached" | "expired" | "sessionOver";

/**
 * Whether a heads-up could go out now, before asking the model: the board is still calling, the subscription
 * counts in this session, it was not warned yet, and it is old enough that its own reply did not already say
 * the call was close.
 */
export function mayRemind(sub: SubscriptionState & { remindedAt: number | null }, current: number, changedAt: number, now: number): boolean {
  return (
    sub.remindedAt === null &&
    !awaitsReset(sub, current) &&
    !isBetweenSessions(changedAt, now) &&
    now - sub.createdAt >= SOON_MS
  );
}

/** Between sessions the board keeps the last session's final number; a number at or below it may belong to the next one. */
export function isBetweenSessions(changedAt: number, now: number): boolean {
  return now - changedAt >= SESSION_IDLE_MS;
}

export type Admission = "thisSession" | "nextSession" | "passed";

/** Which session a number would be waiting for if it were subscribed now; "passed" cannot be subscribed. */
export function admit(target: number, reading: { number: number; changedAt: number }, now: number): Admission {
  if (target > reading.number) return "thisSession";
  return isBetweenSessions(reading.changedAt, now) ? "nextSession" : "passed";
}

/** Still showing the number the board passed before the reset it waits for, so no call time can be predicted yet. */
export function awaitsReset(sub: SubscriptionState, current: number): boolean {
  return sub.waitsForReset && current >= sub.targetNumber;
}

/** `sessions` is today's observations split at resets, oldest first; `current` is the board's number now. */
export function subscriptionOutcome(
  sub: SubscriptionState,
  sessions: Observation[][],
  current: number,
  now: number
): Outcome | null {
  const startedSince = sessions.filter((session) => session[0].observedAt > sub.createdAt);
  // A number taken in the break between sessions waits from the reset, not from when it was taken, so it is
  // not dropped mid-dinner. The reset must come within the TTL: overnight, the board still shows last night's
  // final number, and the next morning's reset must not revive a stale subscription.
  const resetAt = startedSince[0]?.[0].observedAt;
  const waitingSince = resetAt !== undefined && resetAt - sub.createdAt <= SUBSCRIPTION_TTL_MS ? resetAt : sub.createdAt;
  if (now - waitingSince > SUBSCRIPTION_TTL_MS) return "expired";

  if (sub.waitsForReset) {
    if (startedSince.length === 0) return null;
    if (startedSince.length > 1) return "sessionOver";
  } else {
    // The board moving after the subscription, and then resetting, means it was taken during a session now over;
    // after a reset the new session counts up through the same numbers, so the old target would fire falsely.
    const previous = sessions[sessions.length - 2];
    if (previous && sub.createdAt < previous[previous.length - 1].observedAt) return "sessionOver";
  }
  return current >= sub.targetNumber ? "reached" : null;
}

/** "over" counts for no session any more: it expired, or its session ended before reaching it. */
export type Standing = "thisSession" | "nextSession" | "called" | "over";

/** Where a number stands right now, for showing it; the same rules decide when the bot announces or drops it. */
export function standing(sub: SubscriptionState, sessions: Observation[][], current: number, now: number): Standing {
  const outcome = subscriptionOutcome(sub, sessions, current, now);
  if (outcome === "reached") return "called";
  if (outcome !== null) return "over";
  return awaitsReset(sub, current) ? "nextSession" : "thisSession";
}
