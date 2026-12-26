"use client";

import { unstable_rethrow, useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useSyncExternalStore, useTransition, type FormEvent, type MouseEvent } from "react";
import Link from "@/components/link";
import { OneLine } from "@/components/one-line";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { SECURITY_OFFICE } from "@/lib/places";
import { forgetAsked, forgetProofs, keepProof, readProof, rememberAsked, wasAsked } from "@/lib/proof-draft";
import { focusAndGlide, glide } from "../../glide";
import { askAsVisitor, askForItem, cancelRequest } from "./actions";
import {
  nameProblem,
  NO_NAME,
  NO_PHONE,
  NO_PROOF,
  NOT_CANCELLED,
  NOT_SENT,
  phoneProblem,
  proofProblem,
  START,
  type Answer,
} from "./answer";

export interface OwnRequest {
  id: string;
  status: "open" | "ready" | "declined" | "cancelled" | "returned";
  proof: string;
}

/** Another tab may send it, or forget it. */
function onStorage(changed: () => void) {
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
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
  const visitor = userId === null;
  const ask = useSend(visitor ? askAsVisitor : askForItem, NOT_SENT);
  const drafts = userId ?? "visitor";
  const cancel = useSend(cancelRequest, NOT_CANCELLED);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const active = request && (request.status === "open" || request.status === "ready") ? request : null;
  const justSent = visitor && ask.answer.sent;
  const asked = useSyncExternalStore(onStorage, () => visitor && wasAsked(refNo), () => false);
  const sent = justSent || asked;
  const form = open && !active && !sent;

  // Not a new step in the history: Back goes to the list, also with the form open.
  const showForm = (yes: boolean) => window.history.replaceState(null, "", yes ? `${path}?mine=1` : path);

  useEffect(() => {
    if (!open) return;
    if (form) {
      const field = document.getElementById("mine-proof") as HTMLTextAreaElement;
      // What was typed before the login ended. My reports forgets it when the request is there.
      field.value ||= readProof(drafts, refNo);
      (document.getElementById("mine-name") ?? field).focus({ preventScroll: true });
    }
    glide(box.current, "nearest");
  }, [open, form, drafts, refNo]);

  // The button is off while it sends and loses the focus. The field, or what is new, takes it.
  const { answer, pending } = ask;
  useEffect(() => {
    if (pending) return;
    if (answer.sent) {
      window.history.replaceState(null, "", path);
      forgetProofs(refNo);
      rememberAsked(refNo);
      focusAndGlide(box.current);
    } else if (answer.nameField) focusAndGlide(document.getElementById("mine-name"));
    else if (answer.phoneField) focusAndGlide(document.getElementById("mine-phone"));
    else if (answer.field || (answer.error && !onTouch())) focusAndGlide(document.getElementById("mine-proof"));
    else if (answer.error) focusAndGlide(box.current);
  }, [answer, pending, path, refNo]);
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
      ) : sent ? (
        <section className="panel green" aria-labelledby="mine-title">
          <h2 id="mine-title">{justSent ? "Sent to security" : "You asked for this item"}</h2>
          <p>
            <OneLine>{`Go to the ${SECURITY_OFFICE}. Bring your ID and say ${refNo}.`}</OneLine>
          </p>
          <p className="hint">Security compares your words with the item, and may phone you.</p>
          {!justSent && (
            <div className="mine-undo">
              <span>Was it somebody else?</span>
              <Button
                variant="plain"
                onClick={() => {
                  forgetAsked(refNo);
                  showForm(true);
                }}
              >
                Ask for it yourself
              </Button>
            </div>
          )}
        </section>
      ) : form ? (
        <form {...ask.form} className="panel butter">
          <h2>This is mine</h2>
          {answer.error && <Alert variant="error">{answer.error}</Alert>}
          <input type="hidden" name="ref" value={refNo} />
          {visitor && (
            <>
              <Field
                id="mine-name"
                name="name"
                label="Your name"
                autoComplete="name"
                missing={NO_NAME}
                error={answer.nameField}
                defaultValue={answer.name}
                onChange={(event) => event.target.setCustomValidity(nameProblem(event.target.value))}
                required
              />
              <Field
                id="mine-phone"
                name="phone"
                type="tel"
                label="Phone number"
                hint="Only security sees your name and phone number."
                autoComplete="tel"
                missing={NO_PHONE}
                error={answer.phoneField}
                defaultValue={answer.phone}
                onChange={(event) => event.target.setCustomValidity(phoneProblem(event.target.value))}
                required
              />
            </>
          )}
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
              keepProof(drafts, refNo, event.target.value);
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
          {visitor && (
            <p>
              Student or lecturer? <Link href={`/login?next=${encodeURIComponent(`${path}?mine=1`)}`}>Log in instead</Link>
            </p>
          )}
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
            href={`${path}?mine=1`}
            onClick={(event: MouseEvent) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              cancel.setAnswer(START);
              showForm(true);
            }}
          >
            This is mine
          </Button>
          <p className="hint">{visitor ? "No login needed. You describe it, and security compares." : "You describe it, and security compares."}</p>
        </>
      )}
    </div>
  );
}
