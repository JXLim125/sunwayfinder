"use client";

import { unstable_rethrow, useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent, type MouseEvent } from "react";
import { OneLine } from "@/components/one-line";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { SECURITY_OFFICE } from "@/lib/places";
import { forgetProofs, keepProof, readProof } from "@/lib/proof-draft";
import { focusAndGlide, glide } from "../../glide";
import { askForItem, cancelRequest } from "./actions";
import { NO_PROOF, NOT_CANCELLED, NOT_SENT, proofProblem, START, type Answer } from "./answer";

export interface OwnRequest {
  id: string;
  status: "open" | "ready" | "declined" | "cancelled" | "returned";
  proof: string;
}

const onTouch = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

/** A form that also works before JavaScript is there, and keeps its text when the network is gone. */
function useSend(send: (was: Answer, form: FormData) => Promise<Answer>, lost: string) {
  const [first, action] = useActionState(send, START);
  const [answer, setAnswer] = useState(first);
  const [pending, start] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !event.currentTarget.checkValidity()) return;
    if (onTouch()) (document.activeElement as HTMLElement | null)?.blur();
    const form = new FormData(event.currentTarget);
    start(async () => {
      try {
        setAnswer(await send(START, form));
      } catch (cause) {
        unstable_rethrow(cause); // the way to My reports, or to the login
        setAnswer({ error: lost });
      }
    });
  }
  return { answer, setAnswer, pending, form: { action, onSubmit, noValidate: true } };
}

/**
 * "This is mine": the button, the form behind it, or the request that this person already made. `userId` is null for a
 * visitor.
 */
export function Mine({ refNo, userId, request }: { refNo: string; userId: string | null; request: OwnRequest | null }) {
  const path = `/items/${refNo}`;
  const open = useSearchParams().get("mine") === "1";
  const ask = useSend(askForItem, NOT_SENT);
  const cancel = useSend(cancelRequest, NOT_CANCELLED);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const active = request && (request.status === "open" || request.status === "ready") ? request : null;
  const form = userId !== null && open && !active;

  // Not a new step in the history: Back goes to the list, also with the form open.
  const showForm = (yes: boolean) => window.history.replaceState(null, "", yes ? `${path}?mine=1` : path);

  useEffect(() => {
    if (!open) return;
    if (form) {
      const field = document.getElementById("mine-proof") as HTMLTextAreaElement;
      // What was typed before the login ended. My reports forgets it when the request is there.
      field.value ||= readProof(userId, refNo);
      field.focus({ preventScroll: true });
    }
    glide(box.current, "nearest");
  }, [open, form, userId, refNo]);

  // The button is off while it sends and loses the focus. The field, or what is new, takes it.
  const { answer, pending } = ask;
  useEffect(() => {
    if (pending) return;
    if (answer.field || (answer.error && !onTouch())) focusAndGlide(document.getElementById("mine-proof"));
    else if (answer.error) focusAndGlide(box.current);
  }, [answer, pending]);
  const { cancelled, error: notCancelled } = cancel.answer;
  useEffect(() => {
    if (!cancelled && !notCancelled) return;
    if (cancelled) {
      window.history.replaceState(null, "", path);
      forgetProofs(refNo);
    }
    focusAndGlide(box.current);
  }, [cancelled, notCancelled, path, refNo]);

  return (
    <div ref={box} tabIndex={-1} className="mine-box">
      {active ? (
        <section className="panel green" aria-labelledby="mine-title">
          <h2 id="mine-title">{active.status === "ready" ? "Security keeps this item for you" : "You asked for this item"}</h2>
          <p>
            <OneLine>
              {active.status === "ready"
                ? `Come to the ${SECURITY_OFFICE}. Bring your student or staff ID and say ${refNo}.`
                : "Security compares your words with the item. The answer comes to My reports."}
            </OneLine>
          </p>
          <p className="mine-said">
            <span className="mut">You wrote</span>
            {active.proof}
          </p>
          <Button href={`/my-reports#asked-${refNo}`}>See my reports</Button>
          <div className="mine-undo">
            <span>Pressed by mistake?</span>
            <Button
              variant="plain"
              pending={cancel.pending}
              pendingLabel="Cancelling…"
              onClick={() => {
                cancel.setAnswer(START);
                setConfirmCancel(true);
              }}
            >
              Cancel
            </Button>
          </div>
          <Dialog
            open={confirmCancel && !cancelled}
            onClose={() => {
              if (!cancel.pending) setConfirmCancel(false);
            }}
            title={`Cancel request for ${refNo}?`}
          >
            <p>Your description will be lost and security will not keep this item for you.</p>
            {notCancelled && <Alert variant="error" className="mt-4">{notCancelled}</Alert>}
            <form {...cancel.form} className="row end mt-5">
              <input type="hidden" name="ref" value={refNo} />
              <input type="hidden" name="id" value={active.id} />
              <Button variant="secondary" onClick={() => setConfirmCancel(false)} disabled={cancel.pending}>
                Keep it
              </Button>
              <Button type="submit" variant="danger" pending={cancel.pending} pendingLabel="Cancelling…">
                Cancel request
              </Button>
            </form>
          </Dialog>
        </section>
      ) : form ? (
        <form {...ask.form} className="panel butter">
          <h2>This is mine</h2>
          {answer.error && <Alert variant="error">{answer.error}</Alert>}
          <input type="hidden" name="ref" value={refNo} />
          <Field
            as="textarea"
            id="mine-proof"
            name="proof"
            label="Describe something only the owner knows"
            hint="Only security sees this. For example a scratch, a sticker, what is inside or the lock screen. No passwords."
            missing={NO_PROOF}
            error={answer.field}
            defaultValue={answer.proof}
            onChange={(event) => {
              event.target.setCustomValidity(proofProblem(event.target.value));
              keepProof(userId, refNo, event.target.value);
            }}
            rows={4}
            required
          />
          <div className="row">
            <Button type="submit" pending={pending} pendingLabel="Sending…">
              Send to security
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                forgetProofs(refNo);
                showForm(false);
                box.current?.focus({ preventScroll: true });
              }}
            >
              Not mine
            </Button>
          </div>
        </form>
      ) : (
        <>
          {cancelled && <Alert variant="success">Cancelled. Security does not keep this item for you.</Alert>}
          {request?.status === "declined" && !cancelled && (
            <Alert>
              Your last description did not match this item. Is it still yours? Ask again with more details, or go to the{" "}
              {SECURITY_OFFICE}.
            </Alert>
          )}
          <Button
            href={userId ? `${path}?mine=1` : `/login?next=${encodeURIComponent(`${path}?mine=1`)}`}
            onClick={(event: MouseEvent) => {
              if (!userId || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              cancel.setAnswer(START);
              showForm(true);
            }}
          >
            This is mine
          </Button>
          <p className="hint">
            {userId ? "You describe it, and security compares." : "You log in first. Then you describe it, and security compares."}
          </p>
        </>
      )}
    </div>
  );
}
