import type { PollsResult, PollSummary } from "../../src/lib/api-types.ts";

/** Puts a fresh first page over what is loaded, keeping the older pages already scrolled to. */
export function mergeNewest(loaded: PollsResult, fresh: PollsResult): PollsResult {
  const { nextBefore } = fresh;
  const older = nextBefore === null ? [] : loaded.polls.filter((poll) => poll.createdAt < nextBefore);
  return older.length ? { polls: [...fresh.polls, ...older], nextBefore: loaded.nextBefore } : fresh;
}

/** Polls arrive newest first, so each month's group stays in order as pages append. */
export function byMonth(polls: PollSummary[], monthOf: (ms: number) => string): [string, PollSummary[]][] {
  const groups = new Map<string, PollSummary[]>();
  for (const poll of polls) {
    const month = monthOf(poll.createdAt);
    groups.set(month, [...(groups.get(month) ?? []), poll]);
  }
  return [...groups];
}
