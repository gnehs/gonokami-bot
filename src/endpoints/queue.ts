import { db } from "sdk";
import { eq } from "sdk/db";
import { chats, subscriptions } from "../schema.ts";
import type { Lookup, NumberStatus, QueueResult } from "../lib/api-types.ts";
import { requireUser, type EndpointContext } from "../lib/guard.ts";
import { buildDay, callTimeAfter, predictWait, summarizeAccuracy, type DayScore } from "../lib/predict.ts";
import { parseTargetNumber } from "../lib/queue.ts";
import { standing, type SubscriptionState } from "../lib/subscription.ts";
import { getKv, loadModel, readQueue, todaySessions } from "../lib/store.ts";

function parseLookup(lookup: Partial<Lookup> | undefined): SubscriptionState | null {
  const targetNumber = parseTargetNumber(String(lookup?.target));
  if (targetNumber === null || !Number.isFinite(lookup?.createdAt)) return null;
  return { targetNumber, createdAt: lookup!.createdAt!, waitsForReset: lookup!.waitsForReset === true };
}

export default async function (input: { lookup?: Partial<Lookup> }, ctx: EndpointContext): Promise<QueueResult> {
  const user = requireUser(ctx);
  const now = Date.now();
  // The board first: reading it logs a new number, which the sessions then include.
  const reading = await readQueue();
  const [model, sessions, scores] = await Promise.all([loadModel(), todaySessions(now), getKv<DayScore[]>("dayScores")]);

  const statusOf = (sub: SubscriptionState): NumberStatus => {
    const target = sub.targetNumber;
    if (!reading) return { target, standing: "thisSession", predicted: null };
    const stands = standing(sub, sessions, reading.number, now);
    // A number waiting for a reset has no call time until the next session starts.
    const predicted = stands === "thisSession" ? callTimeAfter(now, predictWait(model, now, reading.number, target)) : null;
    return { target, standing: stands, predicted };
  };

  const subs: (SubscriptionState & { chatId: number })[] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.userId, user.id))
    .all();
  const titles = new Map<number, string>();
  for (const sub of subs) {
    const chat = await db.select().from(chats).where(eq(chats.id, sub.chatId)).get();
    titles.set(sub.chatId, chat?.title ?? "私訊");
  }

  const lookup = parseLookup(input.lookup);
  const current = sessions.at(-1);
  return {
    reading,
    today: (current && buildDay(current)?.points) ?? [],
    lookup: lookup && statusOf(lookup),
    accuracy: summarizeAccuracy(scores ?? []),
    subscriptions: subs.map((sub) => ({ ...statusOf(sub), chatId: sub.chatId, chatTitle: titles.get(sub.chatId)! })),
  };
}
