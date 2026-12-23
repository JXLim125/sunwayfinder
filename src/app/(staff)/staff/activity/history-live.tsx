"use client";

import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef } from "react";
import { markOwnLoad } from "@/app/logout/still-here";

export const HISTORY_LIVE_URL = "/staff/activity/live";
const POLL_MS = 5_000;
const MAX_BACKOFF_MS = 60_000;
const GIVE_UP_MS = 30_000;

export interface HistoryPollerOptions {
  /** The stamp of the lines on the page. Null where the page does not know it: not the newest lines. */
  initialStamp: string | null;
  fetch: typeof fetch;
  isVisible: () => boolean;
  isOnline: () => boolean;
  /** Another page navigation is in flight (going.tsx): wait for it to finish. */
  isBlocked: () => boolean;
  onRefresh: () => void;
}

export type HistoryPoller = ReturnType<typeof createHistoryPoller>;

export function createHistoryPoller(options: HistoryPollerOptions) {
  let active = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | null = null;
  let delay = POLL_MS;
  let seen = options.initialStamp;

  const mayAsk = () => active && options.isVisible() && options.isOnline();

  function halt() {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
  }

  function schedule(spent: number) {
    clearTimeout(timer);
    if (mayAsk()) timer = setTimeout(() => void poll(), Math.max(0, delay - spent));
  }

  async function poll() {
    if (!mayAsk() || controller) return;
    clearTimeout(timer);
    const mine = new AbortController();
    controller = mine;
    const giveUp = setTimeout(() => mine.abort(), GIVE_UP_MS);
    const asked = performance.now();
    let answer: { stamp?: unknown } | null = null;
    try {
      const response = await options.fetch(HISTORY_LIVE_URL, { cache: "no-store", signal: mine.signal });
      if (response.ok) answer = await response.json();
    } catch {}
    clearTimeout(giveUp);
    if (controller !== mine) return;
    controller = null;
    delay = answer ? POLL_MS : Math.min(delay * 2, MAX_BACKOFF_MS);
    if (typeof answer?.stamp === "string") {
      const changed = seen !== null && seen !== answer.stamp;
      // While another page is on the way the stamp stays unseen, so the next question refreshes.
      if (!changed || !options.isBlocked()) seen = answer.stamp;
      if (changed && seen === answer.stamp) options.onRefresh();
    }
    schedule(answer ? performance.now() - asked : 0);
  }

  return {
    start() {
      active = true;
      void poll();
    },
    stop() {
      active = false;
      halt();
    },
    /** The tab is visible again, has focus, or the network is back. */
    wake() {
      if (!mayAsk()) {
        halt();
        return;
      }
      void poll();
    },
    setSeen(stamp: string | null) {
      if (stamp !== null) seen = stamp;
    },
  };
}

/**
 * Keeps an open History page as new as the database, also for what another person did. The lines keep their state,
 * because a refresh keeps the page. It is no use for the 12 hours: a script asks, and markOwnLoad marks the refresh.
 */
export function HistoryLive({ initialStamp }: { initialStamp: string | null }) {
  let router: ReturnType<typeof useRouter> | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- matches src/components/live.tsx for server unit tests without AppRouterContext
    router = useRouter();
  } catch {}
  const poller = useRef<HistoryPoller | null>(null);

  const start = useEffectEvent(() =>
    createHistoryPoller({
      initialStamp,
      fetch: (...ask) => fetch(...ask),
      isVisible: () => document.visibilityState === "visible",
      isOnline: () => navigator.onLine,
      isBlocked: () => document.documentElement.dataset.busy !== undefined,
      onRefresh: () => {
        markOwnLoad();
        router?.refresh();
      },
    })
  );

  useEffect(() => {
    const live = start();
    poller.current = live;
    live.start();
    const gone = new AbortController();
    const { signal } = gone;
    for (const [where, type] of [[document, "visibilitychange"], [window, "focus"], [window, "online"]] as const) {
      where.addEventListener(type, live.wake, { signal });
    }
    return () => {
      live.stop();
      gone.abort();
    };
  }, []);

  useEffect(() => {
    poller.current?.setSeen(initialStamp);
  }, [initialStamp]);

  return null;
}
