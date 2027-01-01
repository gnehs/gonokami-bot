import type { CallTime, Lookup, NumberStatus, QueueReading, QueueResult } from "../../src/lib/api-types.ts";
import { MIN_NUMBER } from "../../src/lib/queue.ts";
import { isBetweenSessions, SOON_MS } from "../../src/lib/subscription.ts";
import { taipeiParts } from "../../src/lib/time.ts";

/**
 * - `offline`: the board could not be read.
 * - `closed`: nothing called today; the board still shows an earlier day's last number.
 * - `opening`: reset for a session that has not called its first number.
 * - `calling`: numbers are moving.
 * - `break`: quiet for so long that this session is over.
 */
export type BoardPhase = "offline" | "closed" | "opening" | "calling" | "break";

export function boardPhase(reading: QueueReading | null, now: number): BoardPhase {
  if (!reading) return "offline";
  if (taipeiParts(reading.changedAt).dateKey !== taipeiParts(now).dateKey) return "closed";
  if (reading.number < MIN_NUMBER) return "opening";
  return isBetweenSessions(reading.changedAt, now) ? "break" : "calling";
}

export type TicketStatus =
  | { kind: "waiting"; ahead: number; call: CallTime; soon: boolean }
  | { kind: "called" }
  /** The board passed it in a session now over, so it counts from the next one. */
  | { kind: "nextSession" }
  /** Worth waiting for, but there is no time to give: the board is not moving, or the answer is not here yet. */
  | { kind: "noTime"; phase: BoardPhase };

export type Ticket = {
  target: number;
  status: TicketStatus;
  /** Where the bot will announce it, or null for a number only looked up. */
  subscription: { chatId: number; place: string } | null;
};

export function ticketStatus({ target, standing, predicted }: NumberStatus, reading: QueueReading | null, now: number): TicketStatus {
  const phase = boardPhase(reading, now);
  if (!reading || phase === "closed") return { kind: "noTime", phase };
  if (standing === "called" || standing === "nextSession") return { kind: standing };
  if (phase === "break" || !predicted) return { kind: "noTime", phase };
  // Before the first call the board shows 1000, so the count starts from there.
  const ahead = target - Math.max(reading.number, MIN_NUMBER - 1);
  return { kind: "waiting", ahead, call: predicted, soon: predicted.likely - now <= SOON_MS };
}

/** The looked-up number first, unless a subscription already covers it, then subscriptions in calling order. */
export function ticketsFrom(data: QueueResult, lookup: Lookup | null, now: number): Ticket[] {
  const subscribed = data.subscriptions
    // The bot is about to drop these and say so.
    .filter((sub) => sub.standing !== "over")
    .map((sub): Ticket => ({
      target: sub.target,
      status: ticketStatus(sub, data.reading, now),
      subscription: { chatId: sub.chatId, place: sub.chatId > 0 ? "私訊" : sub.chatTitle },
    }))
    .sort((a, b) => a.target - b.target);
  if (!lookup || subscribed.some((ticket) => ticket.target === lookup.target)) return subscribed;
  const pending: NumberStatus = { target: lookup.target, standing: lookup.waitsForReset ? "nextSession" : "thisSession", predicted: null };
  const status = data.lookup?.target === lookup.target ? data.lookup : pending;
  return [{ target: lookup.target, status: ticketStatus(status, data.reading, now), subscription: null }, ...subscribed];
}
