import type { ChatRetro, ChatSummary, Lookup, MeResult, NumberStatus, PollSummary, PollsResult, QueueResult, RetroResult } from "../../src/lib/api-types.ts";
import { ApiError, type Endpoints } from "./api.ts";

const USER_ID = 1001;
const CHATS: ChatSummary[] = [
  { id: USER_ID, title: "gnehs", type: "private" },
  { id: -1001234500001, title: "五之神午餐團 🍜", type: "supergroup" },
  { id: -1001234500002, title: "辦公室吃貨聯盟", type: "supergroup" },
];
const NAMES = ["小明", "阿凱", "Yuki", "芷晴", "大雄", "Peggy", "老王"];
const ITEMS = ["🍜 單點", "🥚 加蛋", "✨ 超值"];
const DAY = 86_400_000;

let seed = 7;
function rand(): number {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
}

type Choice = { text: string; people: number; item: string | null };
const RAMEN: Choice[] = ITEMS.flatMap((item) => [1, 2].map((people) => ({ text: `+${people} | ${item}`, people, item })));
const PLUS: Choice[] = [1, 2, 4].map((people) => ({ text: `+${people}`, people, item: null }));

function makePolls(chatId: number): PollSummary[] {
  const now = Date.now();
  return Array.from({ length: 31 }, (_, n): PollSummary => {
    const ramen = n % 4 !== 3;
    const pool = ramen ? RAMEN : PLUS;
    const voters = NAMES.filter(() => rand() > 0.35).map((name, v) => {
      const picks = [pool[Math.floor(rand() * pool.length)]];
      return { userId: USER_ID + v, name, choices: picks.map((c) => c.text), people: picks.reduce((s, c) => s + c.people, 0), picks };
    });
    const items = Object.fromEntries(ITEMS.map((item) => [item, 0]));
    for (const voter of voters) for (const pick of voter.picks) if (pick.item) items[pick.item] += pick.people;
    return {
      id: `${chatId}-${n}`,
      question: ramen ? ["今天吃五之神嗎？", "中午拉麵 +1", "週五拉麵團集合", "下班後吃宵夜麵"][n % 3] : "晚上聚餐，+1 報名",
      kind: ramen ? "ramen" : "vote",
      isClosed: n > 0,
      createdAt: now - n * 2.3 * DAY - Math.floor(rand() * 4 * 3_600_000),
      tally: { people: voters.reduce((s, v) => s + v.people, 0), items: ramen ? items : {} },
      voters: voters.map(({ picks: _picks, ...voter }) => voter).sort((a, b) => b.people - a.people),
    };
  });
}

const pollsByChat = new Map<number, PollSummary[]>();
const pollsFor = (chatId: number) => {
  if (!pollsByChat.has(chatId)) pollsByChat.set(chatId, makePolls(chatId));
  return pollsByChat.get(chatId)!;
};

function assertViewable(chatId: number) {
  if (!CHATS.some((c) => c.id === chatId) || new URLSearchParams(location.search).has("notMember")) {
    throw new ApiError("你不在這個群組裡", "NOT_MEMBER");
  }
}

const RETRO_NAMES = [
  "小明", "阿凱", "Yuki", "芷晴", "大雄", "Peggy", "老王", "Kevin", "怡君", "宗翰",
  "Amber", "阿傑", "佩珊", "Ethan", "雅婷", "志豪", "Jolin", "冠宇", "Sandy", "建宏",
  "Mia", "柏翰", "欣怡", "Leo", "郁婷", "家豪", "Tina", "俊傑", "Vivian", "承恩",
  "靜怡", "Ryan", "品妍", "哲瑋", "Cindy", "威廷", "Eric", "思穎", "阿哲", "路人甲",
];

function retroFor(chatId: number): ChatRetro {
  let s = Math.abs(chatId) % 9973 + 11;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const year = 2026;
  const weeks = 53;
  const itemTotals = Object.fromEntries(ITEMS.map((item) => [item, 0]));
  const monthPeople = Array<number>(12).fill(0);
  const weekdayCounts = Array<number>(7).fill(0);
  const gatherings: ChatRetro["gatherings"] = [];
  const weekAttend: number[] = [];
  for (let w = 0; w < weeks; w++) {
    const day = Math.min(364, w * 7 + Math.floor(rnd() * 5));
    const at = Date.UTC(year, 0, 1) + day * DAY + 4 * 3_600_000;
    if (rnd() < 0.15) { weekAttend.push(0); continue; }
    const people = 4 + Math.floor(rnd() * 14) + (w % 9 === 4 ? 8 : 0);
    gatherings.push({ question: "今天吃五之神嗎？", createdAt: at, people });
    monthPeople[new Date(at).getUTCMonth()] += people;
    weekdayCounts[new Date(at).getUTCDay()]++;
    weekAttend.push(people);
  }
  const attendedWeeks = weekAttend.map((n, w) => (n > 0 ? w : -1)).filter((w) => w >= 0);
  const voters = RETRO_NAMES.map((name, v): ChatRetro["voters"][number] => {
    const loyalty = 0.75 * Math.pow(1 - v / RETRO_NAMES.length, 1.6) + 0.04;
    const weekCounts = Array<number>(weeks).fill(0);
    let qqCount = 0;
    for (const w of attendedWeeks) {
      const r = rnd();
      if (r < loyalty) weekCounts[w] = 1 + (rnd() < 0.18 ? 1 : 0) + (rnd() < 0.04 ? 1 : 0);
      else if (rnd() < 0.12) qqCount++;
    }
    const pollsJoined = weekCounts.reduce((a, b) => a + b, 0);
    return {
      userId: USER_ID + v,
      name,
      pollsJoined,
      people: pollsJoined + Math.floor(pollsJoined * rnd() * 0.5),
      qqCount,
      favoriteItem: pollsJoined > 0 ? ITEMS[Math.floor(rnd() * ITEMS.length)] : null,
      weekCounts,
    };
  }).sort((a, b) => b.pollsJoined - a.pollsJoined || b.people - a.people);
  for (const voter of voters) if (voter.favoriteItem) itemTotals[voter.favoriteItem] += voter.people;
  const meIndex = voters.findIndex((v) => v.userId === USER_ID);
  return {
    year,
    pollCount: gatherings.length + 6,
    ramenPollCount: gatherings.length,
    totalPeople: monthPeople.reduce((a, b) => a + b, 0),
    itemTotals,
    gatherings,
    monthPeople,
    weekdayCounts,
    voters,
    me: meIndex >= 0 ? { ...voters[meIndex], rank: meIndex + 1 } : null,
  };
}

// ?board=opening|break|closed|offline shows the page's other states; by default the board calls a number every 20 s.
const BOARD = new URLSearchParams(location.search).get("board") ?? "calling";
const MINUTE = 60_000;
const START = Date.now();
const SESSION: { number: number; at: number }[] = [];
for (let number = 1001, at = START - 190 * MINUTE; at <= START - 4 * MINUTE; at += 6 * MINUTE) {
  SESSION.push({ number, at });
  number += 1 + Math.floor(rand() * 3);
}
const LAST = SESSION[SESSION.length - 1];
let subscribed: { chatId: number; targetNumber: number }[] = [{ chatId: CHATS[1].id, targetNumber: LAST.number + 12 }];

function boardNow(): { number: number; changedAt: number } | null {
  // ?flaky drops the shop's board on every other 30 s.
  if (new URLSearchParams(location.search).has("flaky") && Math.floor((Date.now() - START) / 30_000) % 2 === 1) return null;
  switch (BOARD) {
    case "offline": return null;
    case "opening": return { number: 1000, changedAt: START - 20 * MINUTE };
    case "break": return { number: LAST.number, changedAt: START - 50 * MINUTE };
    case "closed": return { number: LAST.number, changedAt: START - 3 * DAY };
  }
  const calls = Math.floor((Date.now() - START) / 20_000);
  return calls ? { number: LAST.number + calls, changedAt: START + calls * 20_000 } : { number: LAST.number, changedAt: LAST.at };
}

function queueFor(lookup: Lookup | undefined): QueueResult {
  const now = Date.now();
  const reading = boardNow();
  const minuteOfDay = (at: number) => (at / MINUTE + 8 * 60) % 1440;
  const shift = BOARD === "break" ? 46 * MINUTE : 0;
  const today = BOARD === "calling" || BOARD === "break" ? SESSION.map(({ number, at }): [number, number] => [number, minuteOfDay(at - shift)]) : [];
  if (BOARD === "calling" && reading && reading.number > LAST.number) today.push([reading.number, minuteOfDay(reading.changedAt)]);
  const statusOf = (target: number): NumberStatus => {
    if (!reading) return { target, standing: "thisSession", predicted: null };
    if (target <= reading.number) return { target, standing: BOARD === "break" ? "nextSession" : "called", predicted: null };
    const wait = (target - reading.number) * 2.9 * MINUTE;
    return { target, standing: "thisSession", predicted: { likely: now + wait, earliest: now + wait * 0.7, latest: now + wait * 1.5 } };
  };
  return {
    reading,
    today,
    lookup: lookup ? statusOf(lookup.target) : null,
    accuracy: { sampleCount: 1280, dayCount: 43, medianAbsErrorMinutes: 6.4, within10MinutesRate: 0.82 },
    subscriptions: subscribed.map(({ chatId, targetNumber }) => ({ ...statusOf(targetNumber), chatId, chatTitle: CHATS.find((c) => c.id === chatId)!.title })),
  };
}

const delay = <T>(value: () => T, ms = 350) =>
  new Promise<T>((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(value());
      } catch (error) {
        reject(error);
      }
    }, ms)
  );

export function mockCall<N extends keyof Endpoints>(name: N, input: Endpoints[N]["input"]): Promise<unknown> {
  switch (name) {
    case "me":
      return delay<MeResult>(() => ({ user: { id: USER_ID, name: "榮勾絲揪" }, chats: CHATS, startChatId: CHATS[1].id }));
    case "polls": {
      const { chatId, before } = input as Endpoints["polls"]["input"];
      return delay<PollsResult>(() => {
        assertViewable(chatId);
        const rows = pollsFor(chatId).filter((p) => before === undefined || p.createdAt < before).slice(0, 20);
        return { polls: rows, nextBefore: rows.length === 20 ? rows[19].createdAt : null };
      });
    }
    case "queue":
      return delay<QueueResult>(() => queueFor((input as Endpoints["queue"]["input"]).lookup));
    case "subscribe":
      return delay(() => {
        if (new URLSearchParams(location.search).has("noDm")) throw new ApiError("榮勾絲揪還不能私訊你，先去跟他打聲招呼", "CANNOT_MESSAGE");
        const { target } = input as Endpoints["subscribe"]["input"];
        subscribed = [...subscribed.filter((s) => s.chatId !== USER_ID), { chatId: USER_ID, targetNumber: Number(target) }];
        return { ok: true };
      });
    case "unsubscribe":
      return delay(() => {
        const { chatId } = input as Endpoints["unsubscribe"]["input"];
        subscribed = subscribed.filter((s) => s.chatId !== chatId);
        return { ok: true };
      });
    case "avatars": {
      const { chatId, userIds } = input as Endpoints["avatars"]["input"];
      return delay<Endpoints["avatars"]["result"]>(() => {
        assertViewable(chatId);
        return userIds.map((userId) => ({ userId, photo: userId % 2 ? null : fakePhoto(userId) }));
      });
    }
    case "retro": {
      const { chatId } = input as Endpoints["retro"]["input"];
      return delay<RetroResult>(() => {
        assertViewable(chatId);
        return {
          chat: retroFor(chatId),
          queue: {
            year: 2026,
            openDays: 214,
            medianLastNumber: 1126,
            busiestDay: { date: "2026-08-15", lastNumber: 1198 },
            earliestOpen: { date: "2026-03-07", minute: 10 * 60 + 25 },
          },
        };
      });
    }
  }
}

function fakePhoto(seed: number): string {
  const hue = (seed * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="hsl(${hue} 55% 62%)"/><circle cx="20" cy="16" r="7" fill="hsl(${hue} 40% 92%)"/><path d="M7 38c2-8 7-12 13-12s11 4 13 12z" fill="hsl(${hue} 40% 92%)"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
