"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { say } from "@/app/logout/logout-note";
import { offline } from "@/components/offline";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useLeave } from "../leave";
import { hideReportAction, withdrawReportAction, type ActionAnswer } from "./actions";
import type { MyReport } from "./my-reports-data";

type Report = Pick<MyReport, "kind" | "id" | "refNo" | "title">;

/** Runs an action, and when it worked, goes to the list and says so in a word (null: the next page says it). */
function useWork(done: string | null, to = "/my-reports") {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const leaveTo = useLeave();
  const run = (work: () => Promise<ActionAnswer>) => {
    if (offline()) return;
    setError(null);
    startTransition(async () => {
      try {
        const answer = await work();
        if (answer.error) return setError(answer.error);
        if (done) say(done, "success");
        leaveTo(to);
      } catch (problem) {
        unstable_rethrow(problem); // the redirect to the login page
        setError("That did not work. Please try again.");
      }
    });
  };
  const message = error && (
    <Alert variant="error" className="mt-4">
      <p>{error}</p>
    </Alert>
  );
  return { pending, run, message, clear: () => setError(null) };
}

export function WithdrawButton({ kind, id, refNo, title }: Report) {
  const [open, setOpen] = useState(false);
  // My reports says "Report … withdrawn." itself from ?withdrawn=, and keeps it: a toast as well said it twice.
  const { pending, run, message, clear } = useWork(null, `/my-reports?withdrawn=${encodeURIComponent(refNo)}`);
  const close = () => {
    if (pending) return;
    setOpen(false);
    clear();
  };
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        Withdraw this report
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={`Withdraw report ${refNo}?`}
        actions={
          <>
            <Button variant="secondary" onClick={close} disabled={pending}>
              Keep it
            </Button>
            <Button
              variant="danger"
              pending={pending}
              pendingLabel="Withdrawing…"
              onClick={() => run(() => withdrawReportAction(kind, id))}
            >
              Withdraw
            </Button>
          </>
        }
      >
        <p>
          {title}. {kind === "found"
            ? "Use this when you reported it by mistake, or gave the item back yourself."
            : "Use this when you have your item again, or reported it by mistake."}
        </p>
        <p>The report leaves your list and its photo is erased. Pressed by mistake? Go to the security office: they can bring it back.</p>
        {message}
      </Dialog>
    </>
  );
}

export function HideButton({ kind, id, refNo, title }: Report) {
  const [open, setOpen] = useState(false);
  const { pending, run, message, clear } = useWork("Hidden");
  const close = () => {
    if (pending) return;
    setOpen(false);
    clear();
  };
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Hide this report
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={`Hide report ${refNo}?`}
        actions={
          <>
            <Button variant="secondary" onClick={close} disabled={pending}>
              Keep it
            </Button>
            <Button
              variant="danger"
              pending={pending}
              pendingLabel="Hiding…"
              onClick={() => run(() => hideReportAction(kind, id))}
            >
              Hide report
            </Button>
          </>
        }
      >
        <p>{title}. It will leave your list now.</p>
        {message}
      </Dialog>
    </>
  );
}
