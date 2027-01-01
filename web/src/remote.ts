import { useCallback, useEffect, useRef, useState } from "react";
import { toApiError, type ApiError } from "./api.ts";

export type Remote<T> = { data: T | null; error: ApiError | null; loading: boolean; reload: () => void };

const cache = new Map<string, unknown>();

/**
 * Runs `load` whenever `key` changes; stale responses from a previous key are dropped.
 * A key seen before shows its last answer at once while the fresh one is on its way.
 */
export function useRemote<T>(load: () => Promise<T>, key: string): Remote<T> {
  const [state, setState] = useState<{ key: string; data: T | null; error: ApiError | null }>({ key, data: null, error: null });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ key, data: null, error: null });
    load().then(
      (data) => {
        cache.set(key, data);
        if (live) setState({ key, data, error: null });
      },
      (error) => live && setState({ key, data: null, error: toApiError(error) })
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const current = state.key === key ? state : { data: null, error: null };
  const data = current.data ?? ((cache.get(key) as T | undefined) ?? null);
  return { data, error: data ? null : current.error, loading: !data && !current.error, reload };
}

/**
 * Calls `refresh` every `everyMs` while the view is active and on screen, and at once on coming back
 * to it after longer than that.
 */
export function useRefresh(active: boolean, everyMs: number, refresh: () => void) {
  const latest = useRef(refresh);
  useEffect(() => {
    latest.current = refresh;
  });
  const lastRun = useRef(Date.now());
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      if (document.visibilityState !== "visible") return;
      timer = setTimeout(() => {
        lastRun.current = Date.now();
        latest.current();
        arm();
      }, Math.max(0, lastRun.current + everyMs - Date.now()));
    };
    arm();
    document.addEventListener("visibilitychange", arm);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", arm);
    };
  }, [active, everyMs]);
}

/** The current time, re-read every `everyMs` so "3 分鐘前" and countdowns keep moving. */
export function useNow(everyMs: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}
