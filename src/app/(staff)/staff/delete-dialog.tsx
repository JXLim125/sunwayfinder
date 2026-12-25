"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { focusAndGlide } from "@/app/(public)/glide";
import { Icon } from "@/components/icon";
import { OneLine } from "@/components/one-line";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { formatMoney } from "./dates";
import { deleteItemsAction, deleteLostReportsAction } from "./delete-actions";

export type DeleteKind = "items" | "lost";

export interface DeleteTarget {
  id: string;
  refNo: string;
  title: string;
  /** Still waiting for its owner. */
  open: boolean;
  /** Somebody says that it is theirs, or it is kept for somebody. */
  asked: boolean;
  /** The newest cash amount, or null when there is none. */
  cash: number | null;
}

/** Every item by name, with what staff must know before it is gone. */
export function DeleteSummary({ kind, targets }: { kind: DeleteKind; targets: DeleteTarget[] }) {
  const one = targets.length === 1;
  return (
    <>
      <ul className="names">
        {targets.map((target) => (
          <li key={target.id}>
            <OneLine>
              {[
                `${target.refNo} ${target.title}`,
                kind === "items" && target.open && "not claimed yet",
                kind === "items" && target.asked && "somebody asked for it",
                (target.cash ?? 0) > 0 && `${formatMoney(target.cash)} on record`,
              ]
                .filter(Boolean)
                .join(", ")}
            </OneLine>
          </li>
        ))}
      </ul>
      <p>
        {`${one ? "It leaves" : "They leave"} all lists. In History, security and admin still see ${one ? "it with its photo" : "them with their photos"}${
          kind === "items" ? ", the reason and any cash entries" : " and the reason"
        }, and can bring ${one ? "it" : "them"} back.`}
        {kind === "items" && targets.some((target) => !target.open) && " A claim photo is erased for good."}
      </p>
    </>
  );
}

const REASONS = {
  items: ["Donated or disposed after 90 days", "Never handed in", "Duplicate", "Other"],
  lost: ["Duplicate", "Other"],
};

/** The reason of the form, or "" while there is none. */
export function reasonOf(data: FormData): string {
  const choice = String(data.get("choice") ?? "");
  return (choice === "Other" ? String(data.get("own") ?? "") : choice).trim();
}

/** Ready reasons to press. "Other" asks for own words. */
export function DeleteReasons({
  id,
  kind,
  error,
  onChange,
}: {
  id: string;
  kind: DeleteKind;
  error: string | null;
  onChange?: () => void;
}) {
  const [choice, setChoice] = useState("");
  return (
    <fieldset className="reasons" aria-describedby={error ? `${id}-error` : undefined}>
      <legend>Reason</legend>
      {REASONS[kind].map((reason, i) => (
        <label key={reason}>
          <input
            id={i === 0 ? id : undefined}
            type="radio"
            name="choice"
            value={reason}
            checked={choice === reason}
            aria-describedby={reason === "Other" ? `${id}-other` : undefined}
            onChange={() => {
              setChoice(reason);
              onChange?.();
            }}
          />
          <span>{reason}</span>
        </label>
      ))}
      <p id={`${id}-other`} className="hint">
        The student who reported it or asked for it sees this. A visitor does not.
      </p>
      {choice === "Other" && (
        <Field
          label="What is the reason?"
          id={`${id}-own`}
          name="own"
          maxLength={200}
          autoComplete="off"
          autoFocus
          onChange={() => onChange?.()}
        />
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="err">
          <Icon name="error" size={18} />
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function DeleteDialog({
  kind,
  targets,
  revalidate = false,
  onClose,
  onDeleted,
}: {
  kind: DeleteKind;
  /** Null keeps the dialog closed. */
  targets: DeleteTarget[] | null;
  /** Revalidate staff pages on success (lists only; off on item pages so they stay readable). */
  revalidate?: boolean;
  onClose: () => void;
  onDeleted: (message: string) => void;
}) {
  const router = useRouter();
  const formId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const count = targets?.length ?? 0;
  const open = targets !== null;
  const reasonId = `${formId}-reason`;

  useEffect(() => {
    if (error) focusAndGlide(errorRef.current);
  }, [error]);

  // The dialog opens in its own effect, which runs before this one.
  useEffect(() => {
    if (open) document.getElementById(reasonId)?.focus();
  }, [open, reasonId]);

  function close() {
    setError(null);
    setReasonError(null);
    onClose();
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!targets || pending) return;
    const data = new FormData(event.currentTarget);
    const reason = reasonOf(data);
    if (!reason) {
      const other = data.get("choice") === "Other";
      setReasonError(other ? "Write the reason." : "Choose a reason.");
      document.getElementById(other ? `${reasonId}-own` : reasonId)?.focus();
      return;
    }
    setReasonError(null);
    data.set("reason", reason);
    if (revalidate) data.set("revalidate", "1");
    for (const target of targets) data.append("ids", target.id);
    setPending(true);
    setError(null);
    try {
      const result = await (kind === "items" ? deleteItemsAction(data) : deleteLostReportsAction(data));
      if (result.ok) {
        onDeleted(result.message);
        return;
      }
      setError(result.error);
      router.refresh();
    } catch {
      setError("The answer did not arrive. Close this and check the list before you try again.");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  const noun = `${kind === "items" ? "item" : "lost report"}${count === 1 ? "" : "s"}`;
  return (
    <Dialog
      open={open}
      onClose={close}
      title={`Delete ${count} ${noun}?`}
      actions={
        <>
          <Button variant="secondary" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="danger" pending={pending} pendingLabel="Deleting…">
            Delete
          </Button>
        </>
      }
    >
      {targets && (
        <form id={formId} onSubmit={onSubmit} noValidate>
          {error && (
            <div ref={errorRef} tabIndex={-1}>
              <Alert variant="error">{error}</Alert>
            </div>
          )}
          <div>
            <DeleteSummary kind={kind} targets={targets} />
          </div>
          <DeleteReasons id={reasonId} kind={kind} error={reasonError} onChange={() => setReasonError(null)} />
        </form>
      )}
    </Dialog>
  );
}

/** The tick box of one row inside a DeleteList. */
export function SelectRow({ id, refNo }: { id: string; refNo: string }) {
  return (
    <label className="tick shrink-0">
      <input type="checkbox" name="ids" value={id} />
      <span className="sr">Select {refNo}</span>
    </label>
  );
}

/**
 * Puts "Delete selected" above a list. The rows hold a SelectRow, or a submit button named "only"
 * that deletes just that row. Keep it on the page when the list is empty: the message stands here.
 */
export function DeleteList({
  kind,
  targets,
  children,
}: {
  kind: DeleteKind;
  targets: DeleteTarget[];
  children: ReactNode;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const allRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState(0);
  const [chosen, setChosen] = useState<DeleteTarget[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (message) focusAndGlide(messageRef.current);
  }, [message]);

  useEffect(() => {
    if (allRef.current) allRef.current.indeterminate = selected > 0 && selected < targets.length;
  }, [selected, targets.length]);

  const boxes = () => [...formRef.current!.querySelectorAll<HTMLInputElement>("input[name=ids]")];

  function selectAll(checked: boolean) {
    for (const box of boxes()) box.checked = checked;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    const only = data.get("only");
    const ids = only ? [only] : data.getAll("ids");
    const found = targets.filter((target) => ids.includes(target.id));
    if (found.length === 0) return;
    setMessage(null);
    setChosen(found);
  }

  function onDeleted(text: string) {
    setChosen(null);
    setMessage(text);
    formRef.current?.reset();
    setSelected(0);
    router.refresh();
  }

  return (
    <>
      <form
        ref={formRef}
        onSubmit={onSubmit}
        onChange={() => setSelected(boxes().filter((box) => box.checked).length)}
      >
        <div>
          {targets.length > 0 && (
            <div className="pick">
              <label className="check">
                <input
                  ref={allRef}
                  type="checkbox"
                  checked={selected === targets.length}
                  onChange={(event) => selectAll(event.target.checked)}
                />
                <span>
                  Select all<span className="far"> on this page</span>
                </span>
              </label>
              <Button type="submit" variant="quiet" disabled={selected === 0}>
                <Icon name="bin" size={20} />
                Delete selected{selected > 0 && ` (${selected})`}
              </Button>
            </div>
          )}
          {message && (
            <div ref={messageRef} tabIndex={-1} className="mb-3">
              <Alert variant="success">{message}</Alert>
            </div>
          )}
          {children}
        </div>
      </form>
      <DeleteDialog
        kind={kind}
        targets={chosen}
        revalidate
        onClose={() => setChosen(null)}
        onDeleted={onDeleted}
      />
    </>
  );
}
