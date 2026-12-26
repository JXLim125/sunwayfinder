"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useRef } from "react";
import { markOwnLoad } from "@/app/logout/still-here";
import { consumeStaleHref, forgetPrefetches, isStaticFormPath } from "./link";
import { NOTICES_READ } from "./nav-menu";

const POLL_MS = 5_000;
/** After so long without a touch, a key, a mouse move, a click or a scroll the page asks only every SLOW_MS. */
const QUIET_AFTER_MS = 5 * 60_000;
const SLOW_MS = 30_000;
/** Not "mousemove": the pointer events are for a mouse, a finger and a pen. */
const TOUCHES = ["pointermove", "pointerdown", "keydown", "click", "scroll"];
const MAX_BACKOFF_MS = 60_000;
const GIVE_UP_MS = 30_000;
/** Keeps the page-rendering Vercel Function awake (separate from /api/live). Rare, zero page DB queries, not counted as use. */
const KEEP_AWAKE_MS = 4 * 60_000;
const KEEP_AWAKE_PATH = "/privacy";
const ITEM_PATH = /^\/items\/F-\d{1,9}$/i;
const REPORT_PATH = /^\/my-reports\/[FL]-\d{1,9}$/i;

const isMemberOnlyPath = (path: string) =>
  isStaticFormPath(path) || path === "/my-reports" || path.startsWith("/my-reports/");

export type WatchKind = "public" | "member" | "none";

/** Only public and member data pages refresh; form pages and unknown paths only update the unread number. */
export function isWatchedPath(path: string): WatchKind {
  if (path === "/" || ITEM_PATH.test(path)) return "public";
  if (path === "/my-reports" || REPORT_PATH.test(path)) return "member";
  return "none";
}

/** The /api/live address for a page, keeping only the query parameters that change what the page shows. */
export function liveUrlFor(path: string, search: string): string {
  const out = new URLSearchParams();
  out.set("path", path);
  if (path === "/" && search) {
    const raw = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    for (const key of ["q", "category", "page"] as const) {
      const val = raw.get(key);
      if (val) out.set(key, val);
    }
  }
  return `/api/live?${out.toString()}`;
}

export interface LivePollerOptions {
  member: boolean;
  path: string;
  search: string;
  fetch: typeof fetch;
  isVisible: () => boolean;
  isOnline: () => boolean;
  /** Someone is busy with the page: a refresh waits. */
  isBlocked: () => boolean;
  /** A not-found boundary is on the screen: router.refresh() does not clear it, so a full reload is needed. */
  isNotFound?: () => boolean;
  /** This document is itself a reload, so a slow not-found page does not reload for its age again. */
  isReload?: () => boolean;
  onUnread: (count: number) => void;
  onRefresh: () => void;
  onReload?: () => void;
  /** Whether the page that was just opened is an old copy, loaded ahead (link.tsx). */
  consumeStale?: (href: string) => boolean;
}

export type LivePoller = ReturnType<typeof createLivePoller>;

export function createLivePoller(options: LivePollerOptions) {
  let active = false;
  let { member, path, search } = options;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let awakeTimer: ReturnType<typeof setTimeout> | undefined;
  let lastAwakeAt = 0;
  let controller: AbortController | null = null;
  let delay = POLL_MS;
  /** When somebody last touched the page. */
  let touchedAt = 0;
  /** The next question waits only because nobody touches the page, not after an error. */
  let slow = false;
  /** When this page was opened. The first one: when the browser started to load it, which is 0. */
  let openedAt = 0;
  /** Still on the document's first page, before any client-side page change. */
  let initial = true;
  /** A refresh that waits. */
  let pending = false;
  /** Set when /api/live reports the session ended while the header still thinks the user is signed in. */
  let signedOut = false;
  /** The last stamp of each page that is on the screen, or that Back shows again as it was. */
  const seen = new Map<string, string>();
  /** The newest stamp of this page, seen or not. */
  let newest: string | null = null;

  const mayAsk = () =>
    active && (member || isWatchedPath(path) === "public") && options.isVisible() && options.isOnline();
  const canRefresh = () => isWatchedPath(path) === "public" || (member && isWatchedPath(path) === "member");

  function halt() {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
  }

  function scheduleAwake() {
    clearTimeout(awakeTimer);
    if (!active || !options.isVisible() || !options.isOnline()) return;
    const wait = Math.max(0, lastAwakeAt + KEEP_AWAKE_MS - performance.now());
    awakeTimer = setTimeout(() => {
      if (!active || !options.isVisible() || !options.isOnline()) return;
      lastAwakeAt = performance.now();
      void Promise.resolve(options.fetch(KEEP_AWAKE_PATH, { method: "HEAD", cache: "no-store" })).catch(() => {});
      scheduleAwake();
    }, wait);
  }

  /** `spent`: the time since the last question. */
  function schedule(spent: number) {
    clearTimeout(timer);
    const quiet = performance.now() - touchedAt >= QUIET_AFTER_MS;
    slow = quiet && delay === POLL_MS;
    if (mayAsk()) timer = setTimeout(() => void poll(), Math.max(0, (quiet ? Math.max(delay, SLOW_MS) : delay) - spent));
  }

  /** The page is loaded again now, or when nobody is busy with it any more. */
  function refresh() {
    pending = options.isBlocked();
    if (pending) return;
    if (newest !== null) seen.set(liveUrlFor(path, search), newest);
    if (options.isNotFound?.() && options.onReload) options.onReload();
    else options.onRefresh();
  }

  async function poll() {
    if (!mayAsk() || controller) return;
    clearTimeout(timer);
    slow = false;
    const mine = new AbortController();
    controller = mine;
    const giveUp = setTimeout(() => mine.abort(), GIVE_UP_MS);
    const url = liveUrlFor(path, search);
    const asked = performance.now();
    const age = Math.round(asked - openedAt);
    let answer: { stamp?: unknown; unread?: unknown; signedIn?: unknown } | null = null;
    try {
      const response = await options.fetch(seen.has(url) ? url : `${url}&age=${age}`, { cache: "no-store", signal: mine.signal });
      if (response.ok) answer = await response.json();
    } catch {} // the same as an answer that is not ok: ask again later
    clearTimeout(giveUp);
    // The page changed, or this is stopped: the answer is for nobody.
    if (controller !== mine) return;
    controller = null;
    delay = answer ? POLL_MS : Math.min(delay * 2, MAX_BACKOFF_MS);
    if (member && answer?.signedIn === false) {
      // Once: the server sends a login that has ended to Log in. It goes on asking, in case this answer was wrong.
      if (!signedOut && isMemberOnlyPath(path)) options.onRefresh();
      signedOut = true;
    } else if (answer?.signedIn === true) {
      signedOut = false;
    }
    if (member && typeof answer?.unread === "number") options.onUnread(answer.unread);
    if (typeof answer?.stamp === "string" && canRefresh()) {
      newest = answer.stamp;
      const before = seen.get(url);
      // Without a stamp from before, a page that stood unasked for longer (a tab in the background, no network) may be old.
      // A reloaded not-found document skips that age reload, or a slow line would reload it for ever.
      const stale = age > POLL_MS && !(initial && options.isNotFound?.() && options.onReload && options.isReload?.());
      if (pending || (before === undefined ? stale : before !== newest)) refresh();
      else seen.set(url, newest);
    }
    schedule(answer ? performance.now() - asked : 0);
  }

  function open() {
    newest = null;
    pending = false;
    delay = POLL_MS;
    halt();
    if (signedOut && member && isMemberOnlyPath(path)) options.onRefresh();
    else if ((canRefresh() || isStaticFormPath(path)) && options.consumeStale?.(path + search)) refresh();
    void poll();
  }

  return {
    start() {
      active = true;
      lastAwakeAt = touchedAt = performance.now();
      scheduleAwake();
      open();
    },
    stop() {
      active = false;
      clearTimeout(awakeTimer);
      halt();
    },
    setPage(nextPath: string, nextSearch: string) {
      if (nextPath === path && nextSearch === search) return;
      path = nextPath;
      search = nextSearch;
      initial = false;
      openedAt = touchedAt = performance.now();
      if (active) open();
    },
    setMember(next: boolean) {
      if (next === member) return;
      member = next;
      signedOut = false;
      if (!member) options.onUnread(0);
      halt();
      void poll();
    },
    /** The tab is visible again, has the focus, or the network is back. */
    wake() {
      touchedAt = performance.now();
      scheduleAwake();
      void poll();
    },
    /** Runs on each mouse move, so it only notes the time, and asks at once when the page was slow. */
    touch() {
      touchedAt = performance.now();
      if (slow) void poll();
    },
    /** The number is another one now, so an answer that is on the way is too old. */
    onNoticesRead() {
      halt();
      void poll();
    },
    flushPending() {
      if (active && pending) refresh();
    },
  };
}

function isDomBlocked(): boolean {
  if (document.documentElement.dataset.busy !== undefined) return true; // another page is on the way (going.tsx)
  if (document.querySelector('dialog[open], [role="dialog"]')) return true;
  return document.activeElement?.matches("input, textarea, select") ?? false;
}

/** Next.js resets a not-found boundary only on a path change, not on router.refresh(). */
function isDomNotFound(): boolean {
  return document.querySelector("[data-not-found]") !== null;
}

/** Whether this document is itself a reload, so a slow not-found page reloads for its age at most once. */
export function isDomReload(): boolean {
  const entry = performance.getEntriesByType?.("navigation")?.[0] as PerformanceNavigationTiming | undefined;
  return entry?.type === "reload";
}

/**
 * Keeps the open page and the number at "My reports" as new as the database, without a refresh by the person. One for the
 * whole site: it stands in the header, which stays when the page changes, so page and number share one question.
 */
export function Live({ member, onUnread }: { member: boolean; onUnread: (count: number) => void }) {
  const pathname = usePathname();
  const params = useSearchParams()?.toString();
  const search = params ? `?${params}` : "";
  let router: ReturnType<typeof useRouter> | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- last hook with a context; server unit tests render HeaderBar without AppRouterContext
    router = useRouter();
  } catch {}
  const poller = useRef<LivePoller | null>(null);

  const start = useEffectEvent(() =>
    createLivePoller({
      member,
      path: pathname,
      search,
      fetch: (...ask) => fetch(...ask),
      isVisible: () => document.visibilityState === "visible",
      isOnline: () => navigator.onLine,
      isBlocked: isDomBlocked,
      isNotFound: isDomNotFound,
      isReload: isDomReload,
      onUnread,
      onRefresh: () => {
        markOwnLoad();
        router?.refresh();
        forgetPrefetches();
      },
      onReload: () => {
        markOwnLoad();
        window.location.reload();
      },
      consumeStale: consumeStaleHref,
    })
  );

  useEffect(() => {
    const live = start();
    poller.current = live;
    live.start();
    const gone = new AbortController();
    const { signal } = gone;
    addEventListener(NOTICES_READ, live.onNoticesRead, { signal });
    for (const [where, type] of [[document, "visibilitychange"], [window, "focus"], [window, "online"]] as const) {
      where.addEventListener(type, live.wake, { signal });
    }
    // "capture", because the scroll of a box inside the page does not reach the document otherwise.
    for (const type of TOUCHES) document.addEventListener(type, live.touch, { signal, passive: true, capture: true });
    // One moment later, when the focus has moved or the dialog has closed.
    const flush = () => setTimeout(live.flushPending, 0);
    for (const type of ["focusout", "click", "keydown"]) document.addEventListener(type, flush, { signal });
    return () => {
      live.stop();
      gone.abort();
    };
  }, []);

  useEffect(() => poller.current?.setPage(pathname, search), [pathname, search]);
  useEffect(() => poller.current?.setMember(member), [member]);

  return null;
}
