import { useCallback, useEffect, useRef, useState } from "react";
import type { PollsResult } from "../../src/lib/api-types.ts";
import { call, toApiError, type ApiError } from "./api.ts";
import { mergeNewest } from "./pollPages.ts";
import { useRefresh } from "./remote.ts";

// While a poll is open its votes keep changing; otherwise only a new poll can appear.
const OPEN_MS = 30_000;
const QUIET_MS = 5 * 60_000;

/** What each chat showed last, so switching back to one is instant. */
const seen = new Map<number, PollsResult>();

export function usePolls(chatId: number, active: boolean) {
  const [pages, setPages] = useState<PollsResult | null>(seen.get(chatId) ?? null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const live = useRef(true);

  const store = useCallback(
    (update: (loaded: PollsResult | null) => PollsResult) => {
      if (!live.current) return;
      const next = update(seen.get(chatId) ?? null);
      seen.set(chatId, next);
      setPages(next);
      setError(null);
    },
    [chatId]
  );

  const refresh = useCallback(
    () =>
      call("polls", { chatId }).then(
        (fresh) => store((loaded) => (loaded ? mergeNewest(loaded, fresh) : fresh)),
        (cause) => live.current && setError(toApiError(cause))
      ),
    [chatId, store]
  );

  useEffect(() => {
    live.current = true;
    void refresh();
    return () => {
      live.current = false;
    };
  }, [refresh]);

  const hasOpen = pages?.polls.some((poll) => !poll.isClosed) ?? false;
  useRefresh(active, hasOpen ? OPEN_MS : QUIET_MS, refresh);

  const before = pages?.nextBefore ?? null;
  const loadMore = useCallback(async () => {
    if (before === null) return;
    setLoadingMore(true);
    try {
      const page = await call("polls", { chatId, before });
      store((loaded) => ({ polls: [...(loaded?.polls ?? []).filter((poll) => poll.createdAt >= before), ...page.polls], nextBefore: page.nextBefore }));
    } catch (cause) {
      if (live.current) setError(toApiError(cause));
    } finally {
      if (live.current) setLoadingMore(false);
    }
  }, [chatId, before, store]);

  return { pages, error, loadingMore, refresh, loadMore };
}
