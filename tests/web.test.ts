import { test } from "node:test";
import assert from "node:assert/strict";
import type { PollSummary, QueueResult } from "../src/lib/api-types.ts";
import { mergeNewest } from "../web/src/pollPages.ts";
import { boardPhase, ticketsFrom, ticketStatus } from "../web/src/ticket.ts";

const MINUTE = 60_000;
const now = Date.parse("2026-11-06T13:00:00+08:00");
const board = (number: number, minutesAgo: number) => ({ number, changedAt: now - minutesAgo * MINUTE });
const callIn = (minutes: number) => ({ likely: now + minutes * MINUTE, earliest: now + minutes * MINUTE, latest: now + minutes * MINUTE });

test("the board's phase follows its number and how long it has been still", () => {
  assert.equal(boardPhase(null, now), "offline");
  assert.equal(boardPhase(board(1040, 24 * 60), now), "closed");
  assert.equal(boardPhase(board(1000, 50), now), "opening");
  assert.equal(boardPhase(board(1040, 5), now), "calling");
  assert.equal(boardPhase(board(1040, 50), now), "break");
});

test("a waiting ticket counts the numbers ahead and turns urgent at ten minutes", () => {
  const number = { target: 1050, standing: "thisSession" } as const;
  assert.deepEqual(ticketStatus({ ...number, predicted: callIn(30) }, board(1040, 5), now), { kind: "waiting", ahead: 10, call: callIn(30), soon: false });
  const soon = ticketStatus({ ...number, predicted: callIn(9) }, board(1047, 1), now);
  assert.equal(soon.kind === "waiting" && soon.soon, true);
});

test("a called number still says so after the session goes quiet", () => {
  assert.equal(ticketStatus({ target: 1040, standing: "called", predicted: null }, board(1060, 50), now).kind, "called");
});

test("no call time is shown from a board that is not moving", () => {
  for (const reading of [null, board(1040, 24 * 60), board(1040, 50)]) {
    assert.equal(ticketStatus({ target: 1050, standing: "thisSession", predicted: callIn(30) }, reading, now).kind, "noTime");
  }
});

test("a looked-up number prints first, and not twice once it is subscribed", () => {
  const subscription = (target: number, chatId: number) => ({ target, chatId, chatTitle: "群組", standing: "thisSession" as const, predicted: callIn(30) });
  const data: QueueResult = {
    reading: board(1040, 5),
    today: [],
    lookup: { target: 1080, standing: "thisSession", predicted: callIn(90) },
    accuracy: null,
    subscriptions: [subscription(1060, -1), subscription(1050, 7)],
  };
  const lookup = (target: number) => ({ target, createdAt: now, waitsForReset: false });
  assert.deepEqual(ticketsFrom(data, lookup(1080), now).map((t) => t.target), [1080, 1050, 1060]);
  assert.deepEqual(ticketsFrom(data, lookup(1050), now).map((t) => t.target), [1050, 1060]);
});

test("refreshing the newest polls keeps the older pages already loaded", () => {
  const poll = (createdAt: number, people = 0) => ({ id: String(createdAt), createdAt, tally: { people, items: {} } }) as PollSummary;
  const loaded = { polls: [poll(40), poll(30), poll(20), poll(10)], nextBefore: 10 };
  const merged = mergeNewest(loaded, { polls: [poll(50), poll(40, 3)], nextBefore: 40 });
  assert.deepEqual(merged.polls.map((p) => p.createdAt), [50, 40, 30, 20, 10]);
  assert.equal(merged.polls[1].tally.people, 3);
  assert.equal(merged.nextBefore, 10);
});
