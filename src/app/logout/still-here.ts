// The 12 hours (src/lib/supabase/last-use.ts) in the browser. The server has the clock and decides. The browser only
// reports that somebody pressed something, because most presses load nothing: the next page is here already (link.tsx).
// Every browser gets this file, so it names no other area: the address of the log in comes from the server.
export const IDLE_MS = 12 * 60 * 60 * 1000;
/** "press" or "ask", and " desk" when the page shows a staff member. src/proxy.ts answers it, without a page. */
export const USE_HEADER = "x-sf-use";
/** The page that loads itself, without a person: src/proxy.ts does not count it. */
export const OWN_LOAD = "sf-own-load";

const EVERY_MS = 30_000;
const RETRY_MS = 60_000;
/** A press that is older is not told any more: nobody is there now, for example after the computer slept. */
const OLD_MS = 5 * 60_000;

/** `left`: how long the session still lasts, in ms. 0: it has just ended. Null: there is none. */
export interface Answer {
  left: number | null;
  login: string;
}

interface Options {
  ask: (kind: "press" | "ask") => Promise<Answer | null>;
  leave: (login: string) => void;
}

/** For a page that shows a person who is logged in. */
export function createStillHere({ ask, leave }: Options) {
  let stopped = false;
  // 0: not told yet. So the first press goes at once, also when this page did not count as opened by a person.
  let told = 0;
  let pressed = 0;
  let due = Date.now() + IDLE_MS;
  let waiting: ReturnType<typeof setTimeout> | undefined;
  let end: ReturnType<typeof setTimeout>;

  /** Asks a moment after the end, not before it. */
  function endIn(ms: number) {
    clearTimeout(end);
    end = setTimeout(() => void send("ask"), ms + 1000);
  }

  function tellIn(ms: number) {
    clearTimeout(waiting);
    waiting = setTimeout(() => {
      if (Date.now() - pressed < OLD_MS) void send("press");
    }, ms);
  }

  async function send(kind: "press" | "ask") {
    if (kind === "press") told = Date.now();
    const answer = await ask(kind).catch(() => null);
    if (stopped) return;
    if (!answer) {
      // No network, or the server is starting: nobody is logged out for that.
      if (kind === "ask") return endIn(RETRY_MS);
      told = 0;
      tellIn(RETRY_MS);
    } else if (answer.left) {
      due = Date.now() + answer.left;
      endIn(answer.left);
    } else if (answer.left === 0 || Date.now() >= due) {
      leave(answer.login);
    }
    // Else the person logged out in another tab. This page stays until it is used, as before.
  }

  endIn(IDLE_MS);
  return {
    /** Somebody pressed something. The first press goes at once, the others together 30 seconds later. */
    press() {
      pressed = Date.now();
      tellIn(Math.max(0, told + EVERY_MS - pressed));
    },
    /** The tab is visible again: the timers of a computer that slept are late. */
    wake() {
      if (Date.now() >= due) void send("ask");
    },
    stop() {
      stopped = true;
      clearTimeout(waiting);
      clearTimeout(end);
    },
  };
}

/** The log in page with the way back. When the router went there already, the same address again, for a right header. */
export const placeAfter = (login: string, here: { pathname: string; search: string }) =>
  login + (here.pathname === login ? here.search : `?next=${encodeURIComponent(here.pathname + here.search)}`);

/** `desk`: the page shows a staff member. Gives the function that ends it. */
export function watchUse(desk: boolean): () => void {
  const here = createStillHere({
    async ask(kind) {
      const response = await fetch(location.pathname + location.search, {
        method: "POST",
        headers: { [USE_HEADER]: desk ? `${kind} desk` : kind },
        cache: "no-store",
        keepalive: true, // the press may open another document
      });
      return response.ok ? response.json() : null;
    },
    leave: (login) => location.assign(placeAfter(login, location)),
  });
  const gone = new AbortController();
  const { signal } = gone;
  for (const type of ["click", "keydown", "input"]) document.addEventListener(type, here.press, { signal, capture: true, passive: true });
  addEventListener("popstate", here.press, { signal });
  document.addEventListener("visibilitychange", here.wake, { signal });
  addEventListener("focus", here.wake, { signal });
  return () => {
    here.stop();
    gone.abort();
  };
}

/** Before a page loads itself anew because the live question said so. Next.js can turn a refresh into a whole new document. */
export function markOwnLoad() {
  document.cookie = `${OWN_LOAD}=${encodeURIComponent(location.pathname)}; path=/; max-age=30; samesite=lax`;
}
