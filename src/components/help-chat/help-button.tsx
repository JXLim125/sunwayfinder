"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { say } from "@/app/logout/logout-note";
import type { HelpPanel } from "./panel";
import { leaveSheet } from "./sheet-history";
import { closeChat, getTalk, openChat, setUser, subscribe } from "./talk";
import "./help-chat.css";

const BUBBLE = (
  <svg width="28" height="28" viewBox="0 0 38 38" fill="none" stroke="#1D1B18" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {/* A speech bubble that asks. The dot of the question mark is the eye of our logo. */}
    <path d="M9.5 4.6C15 3.5 24 3.4 29 4.8c3 .8 4.6 2.8 4.7 6 .2 4 .1 7.6-.3 11.3-.3 3-2 4.6-5 4.9-3 .3-6 .4-9 .4L11.6 34l.3-6.7c-1 0-2-.1-3-.3-3-.4-4.5-2.2-4.7-5.2-.3-4-.2-7.5 0-11.2.2-3.5 2-5.4 5.3-6Z" fill="#FFFDF6" strokeWidth="2.6" />
    <path d="M14.6 12.2c.2-5 8.9-5 8.9 0 0 3.1-4.4 2.9-4.5 5.8" strokeWidth="2.8" />
    <circle cx="19" cy="22.6" r="2.5" fill="#1D1B18" stroke="none" />
    <circle cx="19.9" cy="21.7" r=".8" fill="#FFFDF6" stroke="none" />
  </svg>
);

let loaded: typeof HelpPanel | null = null;
let loading: Promise<typeof HelpPanel> | null = null;

/** The panel code, fetched once. A failed fetch may be tried again. */
export function loadPanel(): Promise<typeof HelpPanel> {
  loading ??= import("./panel").then(
    (file) => (loaded = file.HelpPanel),
    (error) => {
      loading = null;
      throw error;
    }
  );
  return loading;
}

type Idle = { requestIdleCallback?: (run: () => void, options?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

/** Runs `load` when the page has nothing else to do, so that a press opens the chat at once. Gives the stop. */
export function whenIdle(load: () => void, browser: Idle = globalThis): () => void {
  if (browser.requestIdleCallback && browser.cancelIdleCallback) {
    const id = browser.requestIdleCallback(load, { timeout: 4000 });
    return () => browser.cancelIdleCallback!(id);
  }
  const id = setTimeout(load, 2000); // Safari has no idle callback
  return () => clearTimeout(id);
}
const preload = () => void loadPanel().catch(() => {}); // a press tries again and says it when that fails too

/** One button, always at the same place of the window (help-chat.css). */
export function HelpButton({ who, max }: { who: Promise<string | null>; max: number }) {
  const { open } = useSyncExternalStore(subscribe, getTalk, getTalk);
  const [Panel, setPanel] = useState(() => loaded);
  const [fresh, setFresh] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // "Page not found" has the button too, and inside a public or student page, which has it already, before its <main>.
  const [spare, setSpare] = useState(false);
  useEffect(() => {
    setSpare(button.current?.closest("main") != null);
    if (!getTalk().open) leaveSheet();
  }, []);

  useEffect(() => {
    let here = true;
    who.then((id) => here && setUser(id));
    return () => {
      here = false;
    };
  }, [who]);

  useEffect(() => (Panel ? undefined : whenIdle(preload)), [Panel]);

  useEffect(() => {
    if (!open || Panel) return;
    loadPanel().then(
      (panel) => setPanel(() => panel),
      () => {
        closeChat();
        say("The help did not load. Please try again.", "error");
      }
    );
  }, [open, Panel]);

  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  if (spare) return null;
  return (
    <>
      <button
        type="button"
        ref={button}
        className="help-b"
        hidden={open && Panel !== null}
        aria-haspopup="dialog"
        aria-busy={(open && !Panel) || undefined}
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => {
          setFresh(true);
          openChat();
        }}
      >
        {BUBBLE}
        Ask AI
      </button>
      {open && Panel && <Panel fresh={fresh} max={max} />}
    </>
  );
}
