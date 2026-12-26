"use client";

import { useEffect } from "react";
import { useFormStatus } from "react-dom";
import { forgetLastFind } from "@/app/(member)/find/find-memory";
import { Button } from "@/components/ui/button";
import { forgetProofs } from "@/lib/proof-draft";
import { logOut } from "./actions";
import { keepLoggedOut } from "./kept-note";
import { say, sayKept } from "./logout-note";
import { watchUse } from "./still-here";
import "./logout.css";

/**
 * `desk`: the page shows a staff member. In the staff area the address says that.
 * It stands on every page that shows a person who is logged in, so the 12 hours are watched here.
 */
export function LogoutButton({ desk = false, className = "" }: { desk?: boolean; className?: string }) {
  useEffect(() => watchUse(desk), [desk]);
  const send = async () => {
    try {
      await logOut(desk);
    } catch (answer) {
      // The action ends with a redirect, and that comes here as a thrown one. Anything else did not log out.
      if (!String((answer as { digest?: unknown })?.digest).startsWith("NEXT_REDIRECT")) {
        say("Could not log out. Please try again.", "error");
        return;
      }
      forgetProofs();
      forgetLastFind();
      // Not said here: the hosted site loads a whole new document, which says it, and then it would come twice.
      keepLoggedOut();
      throw answer;
    }
  };
  return (
    <form action={send} className={`out ${className}`.trim()}>
      <Submit />
    </form>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  // Ends when the next page is there in this same document, because this button is gone then, or when logging out failed.
  // A whole new document never ends it: there the note waits in LogoutNote.
  useEffect(() => {
    if (!pending) return;
    const { dataset } = document.documentElement;
    dataset.leaving = "";
    return () => {
      delete dataset.leaving;
      sayKept();
    };
  }, [pending]);
  return (
    <Button type="submit" variant="secondary" size="sm" pending={pending} pendingLabel="Logging out…">
      Log out
    </Button>
  );
}
