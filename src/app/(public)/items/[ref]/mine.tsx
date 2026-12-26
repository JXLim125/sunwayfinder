"use client";

import { unstable_rethrow, useSearchParams } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useSyncExternalStore, useTransition, type FormEvent, type MouseEvent, type RefObject } from "react";
import Link from "@/components/link";
import { OneLine } from "@/components/one-line";
import { Alert } from "@/components/ui/alert";
import { isUuid } from "@/app/(member)/member-helpers";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { SECURITY_OFFICE } from "@/lib/places";
import { askedId, forgetAsked, forgetProofs, keepProof, readProof, rememberAsked } from "@/lib/proof-draft";
import { calmClose, focusAndGlide, glide } from "../../glide";
import { askAsVisitor, askForItem, cancelAsVisitor, cancelRequest } from "./actions";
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

/**
 * A form that also works before JavaScript is there, and keeps its text when the network is gone. `done`: what the browser
 * remembers or forgets when the form closes.
 */
function useSend(
  send: (was: Answer, form: FormData) => Promise<Answer>,
  lost: string,
  box: RefObject<HTMLDivElement | null>,
  done: (result: Answer) => void,
) {
  const [first, action] = useActionState(send, START);
  const [answer, setAnswer] = useState(first);
  const [pending, start] = useTransition();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !event.currentTarget.checkValidity()) return;
    if (onTouch()) (document.activeElement as HTMLElement | null)?.blur();
    const form = new FormData(event.currentTarget);
    form.set("script", "1");
    start(async () => {
      try {
        const result = await send(START, form);
        if (result.sent || result.cancelled || result.over) {
          calmClose(() => {
            done(result);
            setAnswer(result);
          }, box.current);
        } else setAnswer(result);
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
  const box = useRef<HTMLDivElement>(null);
  const asked = useSyncExternalStore(onStorage, () => (visitor ? askedId(refNo) : null), () => null);
  const ask = useSend(visitor ? askAsVisitor : askForItem, NOT_SENT, box, ({ id }) => {
    if (id) rememberAsked(refNo, id);
  });
  const drafts = userId ?? "visitor";
  const [confirmCancel, setConfirmCancel] = useState(false);
  const cancel = useSend(visitor ? cancelAsVisitor : cancelRequest, NOT_CANCELLED, box, () => {
    setConfirmCancel(false);
    if (asked) forgetAsked(refNo, asked);
  });
  const { cancelled, over, error: notCancelled } = cancel.answer;
  const active = request && !cancelled && (request.status === "open" || request.status === "ready") ? request : null;
  // With an id the memory of the browser decides: another tab may have cancelled it.
  const sent = asked || (visitor && ask.answer.sent && !ask.answer.id);
  const cancelId = active ? active.id : asked !== null && isUuid(asked) && asked;
  const form = open && !active && !sent && !cancelled && !over;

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
      if (!answer.id) rememberAsked(refNo);
    } else if (answer.nameField) focusAndGlide(document.getElementById("mine-name"));
    else if (answer.phoneField) focusAndGlide(document.getElementById("mine-phone"));
    else if (answer.field) focusAndGlide(document.getElementById("mine-proof"));
    else if (answer.error) {
      (onTouch() ? box.current : document.getElementById("mine-proof"))?.focus({ preventScroll: true });
      glide(box.current?.querySelector(".alert") ?? null, "nearest"); // the box is higher than the screen of a phone
    }
  }, [answer, pending, path, refNo]);
  useEffect(() => {
    if (cancelled || over) {
      window.history.replaceState(null, "", path);
      forgetProofs(refNo);
    } else if (notCancelled) {
      focusAndGlide(box.current);
    }
  }, [cancelled, over, notCancelled, path, refNo]);

  const undo = cancelId && (
    <>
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
        open={confirmCancel}
        onClose={() => {
          if (!cancel.pending) setConfirmCancel(false);
        }}
        title={`Cancel request for ${refNo}?`}
      >
        <p>
          {visitor
            ? "Security will not compare your description and will not keep this item for you."
            : "Your description will be lost and security will not keep this item for you."}
        </p>
        {notCancelled && <Alert variant="error" className="mt-4">{notCancelled}</Alert>}
        <form {...cancel.form} className="row end mt-5">
          <input type="hidden" name="ref" value={refNo} />
          <input type="hidden" name="id" value={cancelId} />
          <Button variant="secondary" onClick={() => setConfirmCancel(false)} disabled={cancel.pending}>
            Keep it
          </Button>
          <Button type="submit" variant="danger" pending={cancel.pending} pendingLabel="Cancelling…">
            Cancel request
          </Button>
        </form>
      </Dialog>
    </>
  );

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
          {undo}
        </section>
      ) : sent ? (
        <section className="panel green" aria-labelledby="mine-title">
          <h2 id="mine-title">{ask.answer.sent ? "Sent to security" : "You asked for this item"}</h2>
          <p>
            <OneLine>{`Go to the ${SECURITY_OFFICE}. Bring your ID and say ${refNo}.`}</OneLine>
          </p>
          <p className="hint">Security compares your words with the item, and may phone you.</p>
          {undo}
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
              onClick={() =>
                calmClose(() => {
                  forgetProofs(refNo);
                  ask.setAnswer(START);
                  showForm(false);
                }, box.current)
              }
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
          {over && <Alert>{notCancelled}</Alert>}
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
