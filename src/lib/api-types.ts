// Shapes the Mini App endpoints return; the web app imports these as types only.
import type { Accuracy, CallTime, Point } from "./predict.ts";
import type { PollKind, Tally } from "./poll.ts";
import type { QueueReading } from "./queue.ts";
import type { ChatRetro, QueueRetro } from "./retro.ts";
import type { Standing } from "./subscription.ts";

export type ChatSummary = { id: number; title: string; type: string };

export type MeResult = {
  user: { id: number; name: string };
  chats: ChatSummary[];
  startChatId: number | null;
};

export type PollVoter = { userId: number; name: string; choices: string[]; people: number };

export type PollSummary = {
  id: string;
  question: string;
  kind: PollKind;
  isClosed: boolean;
  createdAt: number;
  tally: Tally;
  voters: PollVoter[];
};

export type PollsResult = { polls: PollSummary[]; nextBefore: number | null };

/** A number somebody looked up, sent back on every refresh so it is judged by the session it was looked up in. */
export type Lookup = { target: number; createdAt: number; waitsForReset: boolean };

export type NumberStatus = { target: number; standing: Standing; predicted: CallTime | null };

export type QueueResult = {
  reading: QueueReading | null;
  today: Point[];
  lookup: NumberStatus | null;
  accuracy: Accuracy | null;
  subscriptions: (NumberStatus & { chatId: number; chatTitle: string })[];
};

export type RetroResult = { chat: ChatRetro; queue: QueueRetro };

/** A voter's Telegram profile photo as a data URL, or null when there is none to show. */
export type Avatar = { userId: number; photo: string | null };

export type { Accuracy, CallTime, ChatRetro, Point, QueueReading, QueueRetro, Tally };
