"use client";

import Link from "@/components/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { Icon } from "@/components/icon";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { READY } from "./ready";
import { enterSheet, leaveSheet, sheetIsOpen } from "./sheet-history";
import { fitSize, readSize, stepSize, type Size } from "./size";
import { addReady, ask, closeChat, getTalk, goToLogin, isThinking, letters, setDraft, subscribe, type HelpFailure, type HelpReply } from "./talk";

export { READY };

const PAGES: Record<string, string> = {
  "My reports": "/my-reports",
  "Find my item": "/find",
  "Home page": "/",
  "Privacy page": "/privacy",
  Report: "/report",
};
const PAGE_NAME = new RegExp(`\\b(${Object.keys(PAGES).join("|")})\\b`);

/** Page names become links, the first time each one is named. An address in the text stays text. */
export function withLinks(text: string): (string | { text: string; href: string })[] {
  const seen = new Set<string>();
  const parts: (string | { text: string; href: string })[] = [];
  for (const piece of text.split(PAGE_NAME)) {
    const href = Object.hasOwn(PAGES, piece) && !seen.has(piece) ? PAGES[piece] : null;
    if (href) {
      seen.add(piece);
      parts.push({ text: piece, href });
    } else if (typeof parts.at(-1) === "string") parts[parts.length - 1] += piece;
    else if (piece) parts.push(piece);
  }
  return parts;
}

const FAILURES: Record<Exclude<HelpFailure, "empty" | "long">, string> = {
  user_limit: "You have used all 15 questions for today. Ask again tomorrow. The ready questions still work.",
  site_limit: "The help chat has reached its limit for today. Ask again tomorrow. The ready questions still work.",
  unavailable: "The help chat cannot answer right now. Try again later, or pick a ready question.",
  bad_question: "That question did not work. Write it again in 1 to 300 letters.",
  login: "You are not logged in any more. Your question is still here.",
  slow: "This takes too long, so it was stopped. Please send it again.",
  offline: "No answer came back. Check your internet and send it again.",
};

async function askHelp(questions: string[], stop: AbortSignal): Promise<HelpReply> {
  const response = await fetch("/api/help", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ questions }),
    signal: stop,
  });
  return response.json();
}

// The same screens on which our drop-down is a sheet (globals.css).
// Written as the build writes the CSS rule: a browser rounds the range form differently just under 700 px.
const SHEET = "not (min-width:700px),not (min-height:560px)";
const asSheet = () => matchMedia(SHEET).matches;
const onTouch = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
const COUNT_FROM = 50; // letters left
const SIZE_KEY = "help-size"; // for this tab only

function remember(size: Size) {
  try {
    sessionStorage.setItem(SIZE_KEY, JSON.stringify(size));
  } catch {} // private mode: it is only not remembered
}

/** `fresh`: somebody pressed the button. Else the talk only goes on after a change of page and leaves the focus alone. */
export function HelpPanel({ fresh, max }: { fresh: boolean; max: number }) {
  const talk = useSyncExternalStore(subscribe, getTalk, getTalk);
  const { turns, draft, failed, left, userId } = talk;
  const path = usePathname();
  const query = useSearchParams()?.toString();
  const panel = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const last = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const grab = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  const [readyOpen, setReadyOpen] = useState(false);
  const showReady = turns.length === 0 || readyOpen;
  const thinking = isThinking(talk);
  const wrong = failed === "empty" || failed === "long";
  const over = letters(draft) - max;

  // A sheet over the page on a phone, a panel beside the page on a larger screen.
  useEffect(() => {
    const dialog = panel.current!;
    const sheet = matchMedia(SHEET);
    const show = () => {
      if (dialog.open) dialog.close();
      if (sheet.matches) {
        dialog.showModal();
        enterSheet(closeChat);
      } else {
        dialog.open = true; // show() would take the focus also when nobody pressed anything
        leaveSheet();
      }
    };
    show();
    if (sheet.matches) title.current!.focus();
    else if (fresh) (field.current ?? title.current!).focus();
    sheet.addEventListener("change", show);
    return () => {
      sheet.removeEventListener("change", show);
      leaveSheet();
      dialog.close();
    };
  }, [fresh]);

  // The keyboard of a phone covers the page without making it smaller. The sheet keeps its top and ends above it.
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const fit = () => {
      const { style } = panel.current!;
      const zoomed = seen.scale > 1.01; // with two fingers: then everything stays where it is
      style.setProperty("--seen", zoomed ? "100dvh" : `${seen.height}px`);
      style.setProperty("--from", zoomed ? "0px" : `${Math.max(0, seen.offsetTop)}px`);
    };
    fit();
    seen.addEventListener("resize", fit);
    seen.addEventListener("scroll", fit);
    return () => {
      seen.removeEventListener("resize", fit);
      seen.removeEventListener("scroll", fit);
    };
  }, []);

  // A low sheet scrolls in another element than a high one (end of help-chat.css), and that one starts at its top.
  useEffect(() => {
    const sized = new ResizeObserver(() => {
      if (!asSheet()) return;
      last.current?.scrollIntoView({ block: "start" });
      if (document.activeElement === field.current) field.current?.scrollIntoView({ block: "nearest" });
    });
    sized.observe(panel.current!);
    if (field.current) sized.observe(field.current); // it grows with a long question
    return () => sized.disconnect();
  }, [userId]);

  // Set on the element, not in state: the chat follows the pointer without a render.
  const resize = (size: Size) => {
    const fit = fitSize(size, { width: innerWidth, height: innerHeight });
    panel.current!.style.setProperty("--help-w", `${fit.width}px`);
    panel.current!.style.setProperty("--help-h", `${fit.height}px`);
    return fit;
  };
  useEffect(() => {
    let saved: Size | null = null;
    try {
      saved = readSize(sessionStorage.getItem(SIZE_KEY));
    } catch {}
    if (saved) resize(saved);
  }, []);
  const sizeNow = (): Size => {
    const { width, height } = panel.current!.getBoundingClientRect();
    return { width, height };
  };
  const onGrab = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault(); // else the drag selects text, and dragging a selection cancels the pointer
    event.currentTarget.setPointerCapture(event.pointerId);
    grab.current = { x: event.clientX, y: event.clientY, ...sizeNow() };
  };
  const onDrag = (event: PointerEvent) => {
    const from = grab.current;
    if (from) resize({ width: from.width + from.x - event.clientX, height: from.height + from.y - event.clientY });
  };
  const onDrop = () => {
    if (grab.current) remember(sizeNow());
    grab.current = null;
  };
  const onSizeKeys = (event: KeyboardEvent) => {
    const next = stepSize(sizeNow(), event.key);
    if (!next) return;
    event.preventDefault();
    remember(resize(next));
  };

  useEffect(() => {
    if (readyOpen) list.current?.scrollIntoView({ block: "nearest" });
  }, [readyOpen]);

  const lastTurn = turns.at(-1);
  useEffect(() => {
    last.current?.scrollIntoView({ block: "start" });
  }, [lastTurn?.id, lastTurn?.answer]);

  // iOS moves the page to show a field that it gives the cursor to, before the sheet makes room for the keyboard.
  const takeCursor = (event: MouseEvent) => {
    if (!onTouch() || !asSheet() || document.activeElement === field.current) return;
    event.preventDefault();
    field.current?.focus({ preventScroll: true });
  };
  const send = () => {
    void ask(max, askHelp);
    const refused = getTalk().failed;
    if (refused === "empty" || refused === "long" || !onTouch()) field.current?.focus({ preventScroll: true });
    else field.current?.blur();
  };
  const onKeys = (event: KeyboardEvent) => {
    // While a Chinese or Japanese word is being built, these keys belong to the keyboard.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") closeChat();
    if (event.key === "Enter" && !event.shiftKey && event.target === field.current) {
      event.preventDefault();
      if (!event.repeat) send();
    }
  };
  // The sheet would lie over the page that opens.
  const leave = () => {
    if (asSheet()) closeChat();
  };
  // go() lets the page that opens take the place of the sheet in the history.
  const follow = (close: () => void) => (event: MouseEvent<HTMLAnchorElement>) => {
    const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (sheetIsOpen() && !newTab) {
      if (event.currentTarget.href === location.href) event.preventDefault(); // the page behind the sheet
      else if (!navigator.onLine) return; // the link says it and stays here
    }
    close();
  };
  const more = turns.length > 0 && (
    <button
      type="button"
      className="help-more"
      aria-expanded={readyOpen}
      aria-controls="help-ready"
      onClick={() => setReadyOpen(!readyOpen)}
    >
      Suggestions
      <Icon name="down" size={18} />
    </button>
  );
  const login = `/login?next=${encodeURIComponent(path + (query ? `?${query}` : ""))}`;

  return (
    <dialog
      ref={panel}
      className={fresh ? "help" : "help still"}
      aria-labelledby="help-title"
      onKeyDown={onKeys}
      onCancel={(event) => {
        event.preventDefault();
        closeChat();
      }}
      onClose={() => {
        if (!panel.current?.open) closeChat();
      }}
      onClick={(event) => {
        if (event.target === panel.current) closeChat(); // beside the sheet
      }}
    >
      <button
        type="button"
        className="help-size"
        aria-label="Resize the chat. Arrow left and up make it larger."
        title="Drag to resize"
        onPointerDown={onGrab}
        onPointerMove={onDrag}
        onPointerUp={onDrop}
        onPointerCancel={onDrop}
        onKeyDown={onSizeKeys}
      />
      <div className="help-in">
        <div className="help-head">
          <h2 id="help-title" ref={title} tabIndex={-1}>
            Ask SunwayFinder
          </h2>
          <Button variant="secondary" size="sm" onClick={closeChat} aria-label="Close help">
            Close
          </Button>
        </div>

        <div className="help-talk" tabIndex={0} role="group" aria-label="Questions and answers">
          <p>Hello. What do you want to know about SunwayFinder?</p>
          <div role="log">
            {turns.map((turn) => (
              <div key={turn.id} ref={turn === lastTurn ? last : null} className="help-turn">
                <p className="help-q">
                  <span className="sr">You asked: </span>
                  {turn.question}
                </p>
                {turn.answer === null ? (
                  <p className="help-dots">
                    Thinking
                    <span aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </p>
                ) : (
                  <p>
                    {withLinks(turn.answer).map((part, i) =>
                      typeof part === "string" ? (
                        part
                      ) : (
                        <Link key={i} href={part.href} onClick={follow(leave)}>
                          {part.text}
                        </Link>
                      )
                    )}
                  </p>
                )}
              </div>
            ))}
          </div>
          {showReady && (
            <ul ref={list} id="help-ready" className="help-ready" aria-label="Ready questions">
              {READY.map(({ question, answer }) => (
                <li key={question}>
                  <button
                    type="button"
                    onClick={() => {
                      setReadyOpen(false);
                      addReady(question, answer);
                      if (onTouch()) field.current?.blur();
                    }}
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="help-ask">
          {failed && !wrong && (
            <Alert variant="error">
              <p>
                {FAILURES[failed]}
                {failed === "login" && (
                  <>
                    {" "}
                    <Link href={login} onClick={follow(goToLogin)}>
                      Log in
                    </Link>
                  </>
                )}
              </p>
            </Alert>
          )}
          {!userId && more}
          {userId === null && (
            <Button href={login} variant="secondary" onClick={follow(goToLogin)}>
              Log in to ask your own question
            </Button>
          )}
          {userId && (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                send();
              }}
            >
              <div className="help-lab">
                <label htmlFor="help-field" onClick={takeCursor}>Your question</label>
                {more}
              </div>
              <div className="help-row">
                <textarea
                  id="help-field"
                  ref={field}
                  rows={1}
                  enterKeyHint="send"
                  value={draft}
                  onMouseDown={takeCursor}
                  onChange={(event) => setDraft(event.target.value)}
                  aria-invalid={wrong || undefined}
                  aria-describedby="help-hint"
                />
                <Button type="submit" className="help-send" aria-busy={thinking || undefined} aria-disabled={thinking || undefined}>
                  Send
                </Button>
              </div>
              <div id="help-hint">
                {over > -COUNT_FROM - 1 && !wrong && (
                  <p className={over > 0 ? "help-over" : "hint"}>
                    {over > 0 ? `${over} ${over === 1 ? "letter" : "letters"} too many` : `${-over} ${over === -1 ? "letter" : "letters"} left`}
                  </p>
                )}
                {wrong && (
                  <p className="err" role="alert">
                    <Icon name="error" size={20} />
                    {failed === "empty" ? "Write your question first." : `Make it shorter: ${over + max} of ${max} letters.`}
                  </p>
                )}
                {left !== null && left <= 3 && !failed && (
                  <p className="hint">
                    {left === 0
                      ? "That was your last question for today."
                      : `${left} ${left === 1 ? "question" : "questions"} left today.`}
                  </p>
                )}
              </div>
            </form>
          )}
          <p className="hint">
            AI can be wrong. This chat is gone after a reload or log out.{" "}
            <Link href="/privacy" onClick={follow(leave)}>
              Privacy
            </Link>
          </p>
        </div>
      </div>
    </dialog>
  );
}
