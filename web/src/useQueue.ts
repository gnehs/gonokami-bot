import { useCallback, useEffect, useRef, useState } from "react";
import type { Lookup, QueueResult } from "../../src/lib/api-types.ts";
import { parseTargetNumber } from "../../src/lib/queue.ts";
import { SUBSCRIPTION_TTL_MS } from "../../src/lib/subscription.ts";
import { ApiError, call, toApiError } from "./api.ts";
import { useRefresh } from "./remote.ts";
import { boardPhase } from "./ticket.ts";

// The server re-reads the shop's board at most this often, so asking faster gains nothing.
const LIVE_MS = 30_000;
const IDLE_MS = 5 * 60_000;
const LOOKUP_KEY = "queue-lookup";

/** Kept across reopening the app in line; the server says when it no longer counts. */
function savedLookup(): Lookup | null {
  try {
    const { target, createdAt, waitsForReset } = JSON.parse(localStorage.getItem(LOOKUP_KEY) ?? "{}");
    const number = parseTargetNumber(String(target));
    return number !== null && Date.now() - createdAt < SUBSCRIPTION_TTL_MS ? { target: number, createdAt, waitsForReset: waitsForReset === true } : null;
  } catch {
    return null;
  }
}

function saveLookup(lookup: Lookup | null) {
  try {
    if (lookup === null) localStorage.removeItem(LOOKUP_KEY);
    else localStorage.setItem(LOOKUP_KEY, JSON.stringify(lookup));
  } catch {
    // Storage can be blocked; the number then lives only as long as this page.
  }
}

type Board = QueueResult & { fetchedAt: number };

/** A passing outage keeps the last board on screen; only which subscriptions exist is taken from the new answer. */
function keepBoard(known: Board, fresh: QueueResult): Board {
  const before = (sub: QueueResult["subscriptions"][number]) =>
    known.subscriptions.find((old) => old.chatId === sub.chatId && old.target === sub.target) ?? sub;
  return { ...known, subscriptions: fresh.subscriptions.map(before) };
}

/** The board, kept fresh while `active`, and the one number this person looked up. */
export function useQueue(active: boolean) {
  const [lookup, setLookupState] = useState(savedLookup);
  const [data, setData] = useState<Board | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const generation = useRef(0);

  const setLookup = useCallback((next: Lookup | null) => {
    saveLookup(next);
    setLookupState(next);
  }, []);

  /** True when this call's own answer is now on screen. */
  const reload = useCallback(async (): Promise<boolean> => {
    const mine = ++generation.current;
    try {
      const result = await call("queue", lookup ? { lookup } : {});
      if (mine !== generation.current) return false;
      setData((known) => (known?.reading && !result.reading ? keepBoard(known, result) : { ...result, fetchedAt: Date.now() }));
      setError(result.reading ? null : new ApiError("看板連不上"));
      if (result.lookup?.standing === "over") setLookup(null);
      return true;
    } catch (cause) {
      if (mine === generation.current) setError(toApiError(cause));
      return false;
    }
  }, [lookup, setLookup]);

  useEffect(() => void reload(), [reload]);

  const idle = data !== null && boardPhase(data.reading, Date.now()) === "closed";
  useRefresh(active, idle ? IDLE_MS : LIVE_MS, reload);

  return { data, error, reload, lookup, setLookup };
}
