"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { calmClose, focusAndGlide } from "@/app/(public)/glide";
import { Icon } from "@/components/icon";
import { ItemPhoto, type ItemPhotoProps } from "@/components/item-photo";
import { OneLine } from "@/components/one-line";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { undoAnswerAction, undoClaimAction, undoReceiveAction } from "../items/[id]/actions";
import { undoGiveBackConfirmText } from "../items/[id]/item-rules";
import { DB_ERROR_MESSAGES } from "../errors";
import { unmarkFoundAction } from "../lost/[id]/actions";
import { hideHistoryAction, restoreAction, undoChangeAction } from "./actions";
import type { HistoryRowView, HistoryUndo } from "./history-undo";

export interface HistoryEntry extends HistoryRowView {
  /** The address of the covered copy, or of the photo of a lost report. */
  photo: string | null;
  photoState: ItemPhotoProps["state"];
  /** The rest of the record, made on the server. Null when there is no more to see. */
  more: ReactNode;
}

type ActionResult = { ok: true; message: string } | { ok: false; error: string };

export interface UndoDialogCopy {
  title: string;
  body: string;
  button: string;
  pendingLabel: string;
  needsReason: boolean;
  missingReason?: string;
}

export function undoDialogCopy(undo: HistoryUndo): UndoDialogCopy {
  switch (undo.kind) {
    case "restore":
      return {
        title: `Restore ${undo.refNo}?`,
        body: `${undo.title} ${undo.comesBack} ${
          undo.withdrawn
            ? "It comes back without its photo, because the withdrawal erased it."
            : undo.hasPhoto
              ? "Its photo comes back too."
              : "It has no photo."
        }`,
        button: "Restore",
        pendingLabel: "Restoring…",
        needsReason: false,
      };
    case "undo_change":
      return { title: undo.title, body: undo.comesBack, button: "Undo", pendingLabel: "Saving…", needsReason: false };
    case "undo_receive":
      return {
        title: `Undo the receive of ${undo.refNo}?`,
        body: `${undo.place} becomes free and the item leaves the public list. It waits for security again.${
          undo.hasCash ? " The cash entries stay, and a new line says that the receive was undone." : ""
        }`,
        button: "Undo the receive",
        pendingLabel: "Saving…",
        needsReason: true,
        missingReason: "Say why the receive is wrong.",
      };
    case "undo_claim":
      return {
        title: `Undo the give back of ${undo.refNo}?`,
        body: undoGiveBackConfirmText(undo.hasClaimPhoto),
        button: "Undo the give back",
        pendingLabel: "Saving…",
        needsReason: true,
        missingReason: "Say why the give back is wrong.",
      };
    case "undo_answer": {
      const label = undo.answer === "ready" ? "“Keep it for this person”" : "“Not theirs”";
      return {
        title: `Undo ${label} on ${undo.refNo}?`,
        body: `The request from ${undo.person} becomes open again${undo.phone ? ". If you phoned this person, phone again." : ", and the notice disappears."}`,
        button: "Undo",
        pendingLabel: "Saving…",
        needsReason: false,
      };
    }
    case "unmark_lost_found":
      return {
        title: `Undo, and open ${undo.lostRefNo} again?`,
        body: `The notice disappears, and ${undo.itemRefNo} is not kept for this lost report any more.`,
        button: "Undo",
        pendingLabel: "Saving…",
        needsReason: false,
      };
  }
}

/** What the bin of a line asks. */
export function hideDialogCopy({ label, refNo, thing, undo, endsRestore }: HistoryRowView): { title: string; body: string; button: string } {
  if (endsRestore) {
    const photo = undo?.kind === "restore" && undo.hasPhoto ? ", and its photo is erased for good" : "";
    return {
      title: `Delete ${refNo} for good?`,
      body: `Without this line ${refNo} cannot come back${photo}. The line leaves History for everybody.`,
      button: "Delete for good",
    };
  }
  const stays = thing ? `The ${thing === "lost" ? "lost report" : "item"} does not change.` : "Nothing else changes.";
  return {
    title: "Delete this line?",
    body: `“${label}”${refNo ? ` of ${refNo}` : ""} leaves History for everybody${undo ? ", and it cannot be undone any more" : ""}. ${stays}`,
    button: "Delete the line",
  };
}

/** An old open page can offer Undo for an item that was deleted since: every function answers item_not_found then. */
const goneMeanwhile = (result: ActionResult): ActionResult =>
  !result.ok && result.error === DB_ERROR_MESSAGES.item_not_found
    ? { ok: false, error: "This item was deleted in the meantime, so this cannot be undone. You see the newest state now." }
    : result;

export function undoRequest(undo: HistoryUndo, reason: string): Promise<ActionResult> {
  const data = new FormData();
  switch (undo.kind) {
    case "restore":
      data.set("kind", undo.targetKind);
      data.set("id", undo.targetId);
      return restoreAction(data);
    case "undo_change":
      data.set("entry", String(undo.entry));
      data.set("itemId", undo.itemId);
      return undoChangeAction(data).then((result) => (result.ok ? { ok: true, message: undo.done } : result));
    case "undo_receive":
      data.set("itemId", undo.itemId);
      data.set("reason", reason);
      return undoReceiveAction(data).then(goneMeanwhile);
    case "undo_claim":
      data.set("itemId", undo.itemId);
      data.set("reason", reason);
      return undoClaimAction(data).then(goneMeanwhile);
    case "undo_answer":
      data.set("requestId", undo.requestId);
      if (undo.phone) data.set("phone", undo.phone);
      return undoAnswerAction(data).then(goneMeanwhile);
    case "unmark_lost_found":
      data.set("reportId", undo.reportId);
      return unmarkFoundAction(data);
  }
}

function hideRequest(entry: HistoryEntry): Promise<ActionResult> {
  const data = new FormData();
  data.set("entry", String(entry.id));
  if (entry.endsRestore && entry.undo?.kind === "restore" && entry.undo.hasPhoto) data.set("photo", "1");
  return hideHistoryAction(data);
}

function HistoryRow({
  entry,
  first,
  busy,
  onUndo,
  onHide,
}: {
  entry: HistoryEntry;
  first: boolean;
  busy: boolean;
  onUndo: () => void;
  onHide: () => void;
}) {
  const [open, setOpen] = useState(false);
  const what = [entry.label, entry.refNo].filter(Boolean).join(", ");
  // The picture does the same as the name, so it is for the pointer only: one stop for the keyboard and screen readers.
  const toggle = () => (open ? calmClose(() => setOpen(false)) : setOpen(true));
  const thumb =
    entry.category === null ? (
      <div className="iph thumb drawn">
        <Icon name={entry.name === "Shelf" ? "shelf" : "list"} />
      </div>
    ) : (
      <ItemPhoto size="thumb" src={entry.photo} alt={`Photo for ${entry.refNo}`} category={entry.category} state={entry.photoState} first={first} />
    );
  return (
    <li>
      {entry.more ? (
        <button type="button" className="pic-go" tabIndex={-1} aria-hidden="true" onClick={toggle}>
          {thumb}
        </button>
      ) : (
        thumb
      )}
      <div className="wrap-anywhere">
        <p className="row">
          <strong>
            {entry.more ? (
              <button type="button" aria-expanded={open} aria-controls={`more-${entry.id}`} onClick={toggle}>
                {entry.name}
              </button>
            ) : (
              entry.name
            )}
          </strong>
          <Badge tone={entry.tone}>{entry.label}</Badge>
        </p>
        {entry.line && (
          <p className="whitespace-pre-wrap">
            <OneLine>{entry.line}</OneLine>
          </p>
        )}
        {entry.where && (
          <p className="mut">
            <OneLine>{entry.where}</OneLine>
          </p>
        )}
        <p className="mut">
          {entry.refNo && <span className="code">{entry.refNo}. </span>}
          {entry.staff}
        </p>
      </div>
      <p className="when">
        {entry.day} <span className="mut">{entry.time}</span>
      </p>
      <div className="acts">
        {entry.more && (
          <Button
            variant="plain"
            className="see"
            aria-label={`${open ? "View less" : "View more"}: ${what}`}
            aria-expanded={open}
            aria-controls={`more-${entry.id}`}
            onClick={toggle}
          >
            {open ? "View less" : "View more"}
          </Button>
        )}
        {entry.undo && (
          <Button variant="plain" className="sym" data-tip="Undo" aria-label={`Undo: ${what}`} disabled={busy} onClick={onUndo}>
            <Icon name="undo" size={22} />
          </Button>
        )}
        <Button variant="quiet" className="sym" data-tip="Delete this line" aria-label={`Delete this line: ${what}`} disabled={busy} onClick={onHide}>
          <Icon name="bin" size={22} />
        </Button>
      </div>
      {entry.more && (
        <div id={`more-${entry.id}`} className="rec" hidden={!open}>
          {entry.more}
        </div>
      )}
    </li>
  );
}

/** The lines of History. It stays on the page when there is none, because the message of the last press stands here. */
export function HistoryList({ rows }: { rows: HistoryEntry[] }) {
  const router = useRouter();
  const [asking, setAsking] = useState<{ entry: HistoryEntry; undo: HistoryUndo | null } | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedback) focusAndGlide(feedbackRef.current);
  }, [feedback]);

  const undoCopy = asking?.undo ? undoDialogCopy(asking.undo) : null;
  const copy = asking && (undoCopy ?? { ...hideDialogCopy(asking.entry), pendingLabel: "Deleting…" });

  function ask(entry: HistoryEntry, undo: HistoryUndo | null) {
    setReason("");
    setReasonError(null);
    setAsking({ entry, undo });
  }

  async function confirm() {
    if (!asking || pending) return;
    const trimmed = reason.trim();
    if (undoCopy?.needsReason && !trimmed) {
      setReasonError(undoCopy.missingReason ?? "Enter a reason.");
      document.getElementById("field-history-undo-reason")?.focus({ preventScroll: true });
      return;
    }
    setPending(true);
    setReasonError(null);
    let result: ActionResult;
    try {
      result = await (asking.undo ? undoRequest(asking.undo, trimmed) : hideRequest(asking.entry));
    } catch {
      result = { ok: false, error: "The answer did not arrive. Check the list, then try again." };
    }
    setPending(false);
    setAsking(null);
    setFeedback(result.ok ? { ok: true, text: result.message } : { ok: false, text: result.error });
    // Also after a refusal: the list was old.
    router.refresh();
  }

  return (
    <>
      {feedback && (
        <div ref={feedbackRef} tabIndex={-1} className="mb-3.5">
          <Alert variant={feedback.ok ? "success" : "error"}>{feedback.text}</Alert>
        </div>
      )}
      {rows.length === 0 ? (
        <EmptyState plain title="Nothing yet" description="What staff do with items appears here." />
      ) : (
        <ul className="history">
          {rows.map((entry, i) => (
            <HistoryRow
              key={entry.id}
              entry={entry}
              first={i < 6}
              busy={pending}
              onUndo={() => ask(entry, entry.undo)}
              onHide={() => ask(entry, null)}
            />
          ))}
        </ul>
      )}

      <Dialog
        open={asking !== null}
        onClose={() => !pending && setAsking(null)}
        title={copy?.title ?? ""}
        actions={
          copy && (
            <>
              <Button variant="secondary" disabled={pending} onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button
                variant={undoCopy ? "primary" : "danger"}
                pending={pending}
                pendingLabel={copy.pendingLabel}
                onClick={() => void confirm()}
              >
                {copy.button}
              </Button>
            </>
          )
        }
      >
        {copy && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void confirm();
            }}
            noValidate
          >
            <p className="wrap-anywhere">
              <OneLine>{copy.body}</OneLine>
            </p>
            {undoCopy?.needsReason && (
              <div className="mt-3.5">
                <Field
                  id="field-history-undo-reason"
                  label="Reason"
                  name="reason"
                  required
                  maxLength={200}
                  autoComplete="off"
                  value={reason}
                  error={reasonError ?? undefined}
                  onChange={(event) => {
                    setReason(event.target.value);
                    if (reasonError) setReasonError(null);
                  }}
                />
              </div>
            )}
          </form>
        )}
      </Dialog>
    </>
  );
}
