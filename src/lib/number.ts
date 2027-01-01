import { db, api, BotApiError, EndpointError } from "sdk";
import { and, eq, sql } from "sdk/db";
import { subscriptions } from "../schema.ts";
import { parseTargetNumber, type QueueReading } from "./queue.ts";
import { predictWait, type Model } from "./predict.ts";
import { loadModel, predictCallTime, readQueue, todaySessions } from "./store.ts";
import { mention, type CallbackQuery, type Message, type User } from "./telegram.ts";
import { admit, awaitsReset, mayRemind, SOON_MS, subscriptionOutcome, type Admission, type Outcome, type SubscriptionState } from "./subscription.ts";
import { formatClock } from "./time.ts";
import {
  cancelGoneText,
  cancelledText,
  cancelNothingText,
  cancelNotOwnerText,
  cancelToastText,
  changedText,
  currentNumberText,
  almostText,
  expiredText,
  invalidNumberText,
  nextSessionText,
  passedText,
  predictionFailedText,
  predictionText,
  reachedText,
  sessionOverText,
  subscribeHintText,
  subscribedAlreadyText,
  subscribedNextSessionText,
  subscribedText,
  unreachableText,
  waitsForResetText,
} from "./voice.ts";

type Subscription = SubscriptionState & {
  remindedAt: number | null;
  chatId: number;
  userId: number;
  firstName: string;
  messageId: number;
};

function cancelMarkup(userId: number) {
  return { inline_keyboard: [[{ text: "🚫 取消叫號通知", callback_data: `cancelnumber_${userId}` }]] };
}

async function clearButton(chatId: number, messageId: number) {
  try {
    await api.editMessageReplyMarkup({ chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } });
  } catch (error) {
    if (!(error instanceof BotApiError && error.code === 400)) throw error;
  }
}

async function findSubscription(chatId: number, userId: number): Promise<Subscription | null> {
  return db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.chatId, chatId), eq(subscriptions.userId, userId)))
    .get();
}

/** Matching the message too means a subscription replaced meanwhile by /number is left alone. */
async function deleteSubscription(sub: Subscription): Promise<boolean> {
  const { rowsAffected } = await db
    .delete(subscriptions)
    .where(
      eq(subscriptions.chatId, sub.chatId),
      eq(subscriptions.userId, sub.userId),
      eq(subscriptions.messageId, sub.messageId)
    );
  return rowsAffected > 0;
}

async function predictionLine(reading: QueueReading, target: number): Promise<string> {
  if (target <= reading.number) return `\n${nextSessionText()}`;
  try {
    const now = Date.now();
    const { likely, earliest, latest } = await predictCallTime(reading.number, target, now);
    const times = { likely: formatClock(likely), earliest: formatClock(earliest), latest: formatClock(latest) };
    return `\n${predictionText(times, { soon: likely - now <= SOON_MS, hasRange: times.earliest !== times.latest })}`;
  } catch (error) {
    console.error("prediction failed", error);
    return `\n${predictionFailedText()}`;
  }
}

async function reply(message: Message, text: string, extra: Record<string, unknown> = {}) {
  return api.sendMessage({
    chat_id: message.chat.id,
    text,
    parse_mode: "HTML",
    reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true },
    ...extra,
  });
}

export async function handleNumberCommand(message: Message, arg: string | undefined) {
  const from = message.from!;
  const reading = await readQueue();
  if (!reading) return reply(message, unreachableText());

  let text = currentNumberText(reading.number);
  const existing = await findSubscription(message.chat.id, from.id);

  if (arg === undefined) {
    if (existing) {
      text += `\n${awaitsReset(existing, reading.number) ? subscribedNextSessionText(existing.targetNumber) : subscribedAlreadyText(existing.targetNumber)}`;
      text += await predictionLine(reading, existing.targetNumber);
      return reply(message, text, { reply_markup: cancelMarkup(from.id) });
    }
    return reply(message, `${text}\n\n${subscribeHintText()}`);
  }

  const target = parseTargetNumber(arg);
  if (target === null) {
    return reply(message, `${text}\n${invalidNumberText()}`);
  }
  const admission = admit(target, reading, Date.now());
  if (admission === "passed") {
    return reply(message, `${text}\n${passedText(target)}`);
  }
  await subscribe({ chatId: message.chat.id, user: from, target, admission, reading }, (body, extra) => reply(message, body, extra));
}

type Request = {
  chatId: number;
  user: User;
  target: number;
  admission: Exclude<Admission, "passed">;
  reading: QueueReading;
};

/**
 * Confirms in the chat, then stores the subscription, replacing the one this person already had there.
 * Sending first means a chat the bot cannot write to never ends up with a subscription nobody hears from.
 */
async function subscribe(
  { chatId, user, target, admission, reading }: Request,
  send: (text: string, extra: Record<string, unknown>) => Promise<{ message_id: number }>
) {
  const existing = await findSubscription(chatId, user.id);
  const waitsForReset = admission === "nextSession";

  let text = currentNumberText(reading.number);
  if (existing) text += `\n${changedText(existing.targetNumber, target)}`;
  else if (!waitsForReset) text += `\n${subscribedText(target)}`;
  if (waitsForReset) text += `\n${waitsForResetText(reading.number, target)}`;
  text += await predictionLine(reading, target);

  const sent = await send(text, { reply_markup: cancelMarkup(user.id) });
  const row = {
    chatId,
    userId: user.id,
    firstName: user.first_name,
    targetNumber: target,
    messageId: sent.message_id,
    createdAt: Date.now(),
    waitsForReset,
    remindedAt: null,
  };
  await db
    .insert(subscriptions)
    .values(row)
    .onConflictDoUpdate({ target: [subscriptions.chatId, subscriptions.userId], set: row });
  if (existing) await clearButton(chatId, existing.messageId);
}

/** The Mini App's subscribe button: the bot confirms, and later announces the number, in the private chat. */
export async function subscribePrivately(user: User, target: number) {
  const reading = await readQueue();
  if (!reading) throw new EndpointError("看板現在連不上，等等再試", { code: "BOARD_UNREACHABLE" });
  const admission = admit(target, reading, Date.now());
  if (admission === "passed") throw new EndpointError(`${target} 號已經叫過了`, { code: "PASSED" });
  try {
    await subscribe({ chatId: user.id, user, target, admission, reading }, (text, extra) =>
      api.sendMessage({ chat_id: user.id, text, parse_mode: "HTML", ...extra })
    );
  } catch (error) {
    // 403: never started the bot, or blocked it. 400 "chat not found": never met it at all.
    const unwritable = error instanceof BotApiError && (error.code === 403 || /chat not found/i.test(error.description));
    if (!unwritable) throw error;
    throw new EndpointError("榮勾絲揪還不能私訊你，先去跟他打聲招呼", { code: "CANNOT_MESSAGE" });
  }
}

/** Cancels this person's own subscription in one chat; a subscription already gone counts as cancelled. */
export async function unsubscribe(chatId: number, userId: number) {
  const sub = await findSubscription(chatId, userId);
  if (!sub) return;
  await deleteSubscription(sub);
  await clearButton(chatId, sub.messageId);
}

export async function handleCancelNumber(query: CallbackQuery, ownerId: number) {
  const message = query.message;
  if (!message) return api.answerCallbackQuery({ callback_query_id: query.id, text: cancelGoneText() });
  if (ownerId !== query.from.id) {
    return api.answerCallbackQuery({ callback_query_id: query.id, text: cancelNotOwnerText() });
  }

  await clearButton(message.chat.id, message.message_id);
  const sub = await findSubscription(message.chat.id, query.from.id);
  if (!sub) return api.answerCallbackQuery({ callback_query_id: query.id, text: cancelNothingText() });

  await deleteSubscription(sub);
  if (sub.messageId !== message.message_id) await clearButton(sub.chatId, sub.messageId);
  await api.answerCallbackQuery({ callback_query_id: query.id, text: cancelToastText() });
  await reply(message, cancelledText(sub.targetNumber));
}

function outcomeText(sub: Subscription, outcome: Outcome): string {
  const who = mention(sub.userId, sub.firstName);
  if (outcome === "reached") return reachedText(who, sub.targetNumber);
  if (outcome === "expired") return expiredText(who, sub.targetNumber);
  return sessionOverText(who, sub.targetNumber);
}

async function send(sub: Subscription, text: string) {
  await api.sendMessage({
    chat_id: sub.chatId,
    text,
    parse_mode: "HTML",
    reply_parameters: { message_id: sub.messageId, allow_sending_without_reply: true },
  });
}

/** Marking first means overlapping ticks never warn twice; a failed send is not retried, so nobody is warned late. */
async function claimReminder(sub: Subscription, now: number): Promise<boolean> {
  const { rowsAffected } = await db
    .update(subscriptions)
    .set({ remindedAt: now })
    .where(
      eq(subscriptions.chatId, sub.chatId),
      eq(subscriptions.userId, sub.userId),
      eq(subscriptions.messageId, sub.messageId),
      sql`${subscriptions.remindedAt} IS NULL`
    );
  return rowsAffected > 0;
}

/**
 * Called every minute: announce reached numbers, warn when one is predicted within ten minutes, and drop
 * subscriptions older than five hours or from a finished session.
 */
export async function notifySubscribers(reading: QueueReading) {
  const subs: Subscription[] = await db.select().from(subscriptions).all();
  if (subs.length === 0) return 0;
  const now = Date.now();
  const sessions = await todaySessions(now);
  let model: Model | null = null;
  let notified = 0;
  for (const sub of subs) {
    const outcome = subscriptionOutcome(sub, sessions, reading.number, now);
    if (!outcome) {
      if (!mayRemind(sub, reading.number, reading.changedAt, now)) continue;
      model ??= await loadModel();
      const wait = predictWait(model, now, reading.number, sub.targetNumber);
      if (wait.likely * 60_000 > SOON_MS || !(await claimReminder(sub, now))) continue;
      try {
        const likely = formatClock(now + wait.likely * 60_000);
        await send(sub, almostText(mention(sub.userId, sub.firstName), sub.targetNumber, reading.number, likely));
        notified += 1;
      } catch (error) {
        console.error("reminder failed", { sub, error: String(error) });
      }
      continue;
    }

    // Whoever deletes the row sends the message, so overlapping ticks never announce twice.
    if (!(await deleteSubscription(sub))) continue;
    try {
      await send(sub, outcomeText(sub, outcome));
      await clearButton(sub.chatId, sub.messageId);
      notified += 1;
    } catch (error) {
      console.error("subscription notify failed", { sub, error: String(error) });
    }
  }
  return notified;
}
