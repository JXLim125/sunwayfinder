"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { takeLoggedOut } from "./kept-note";

type Kind = "success" | "error";
interface Note { text: string; kind: Kind }
const EVENT = "sf-logout";
export const LOGGED_OUT = "You are logged out.";

/** Shows a short message that stays while the page changes. */
export const say = (text: string, kind: Kind) => window.dispatchEvent(new CustomEvent<Note>(EVENT, { detail: { text, kind } }));

/** "You are logged out." where the next page is: in this document or a whole new one. Only one of them gets it. */
export const sayKept = () => void (takeLoggedOut() && say(LOGGED_OUT, "success"));

// Stands in the root layout, which stays when the page changes: a screen reader only reads
// what appears in a live region that was already there.
export function LogoutNote() {
  const [note, setNote] = useState<Note | null>(null);
  useEffect(() => {
    let timer = 0;
    const show = (event: Event) => {
      setNote((event as CustomEvent<Note>).detail);
      clearTimeout(timer);
      timer = window.setTimeout(() => setNote(null), 5000);
    };
    window.addEventListener(EVENT, show);
    // A moment later, because a screen reader has to know the empty live region of a new document first.
    const kept = window.setTimeout(sayKept, 300);
    return () => {
      clearTimeout(kept);
      window.removeEventListener(EVENT, show);
      clearTimeout(timer);
    };
  }, []);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-4 bottom-24 z-10 grid justify-items-center">
      {note && (
        <p className={`alert ${note.kind} animate-[pop_.3s_ease]`}>
          <Icon name={note.kind} size={22} />
          {note.text}
        </p>
      )}
    </div>
  );
}
