"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { focusAndGlide } from "@/app/(public)/glide";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ItemCard, ItemPicker, type PickItem } from "../../item-picker";
import type { SimpleActionResult } from "../../items/[id]/logic";
import { markFoundAction, unmarkFoundAction } from "./actions";

export type FoundItem = PickItem;

type Confirm = { kind: "mark"; item: FoundItem } | { kind: "undo" };

/** The next step of a lost report: which stored item it is, or the item that was found for it. */
export function FoundPanel({
  report,
  owner,
  found,
  candidates,
  closest,
}: {
  report: { id: string; refNo: string; closed: boolean };
  owner: string;
  found: FoundItem | null;
  /** Every stored item, the closest first. */
  candidates: FoundItem[];
  /** How many of them likelyItems found close; those stand first. */
  closest: number;
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedback) focusAndGlide(feedbackRef.current);
  }, [feedback]);

  async function save() {
    if (!confirm) return;
    const data = new FormData();
    data.set("reportId", report.id);
    if (confirm.kind === "mark") data.set("itemId", confirm.item.id);
    setPending(true);
    setFeedback(null);
    try {
      const result: SimpleActionResult = await (confirm.kind === "mark" ? markFoundAction(data) : unmarkFoundAction(data));
      setFeedback({ ok: result.ok, message: result.ok ? result.message : result.error });
    } catch {
      setFeedback({ ok: false, message: "The answer did not arrive. Look at this page again before you try once more." });
    } finally {
      setPending(false);
      setConfirm(null);
      router.refresh();
    }
  }

  return (
    <div className="next">
      <Dialog
        open={confirm !== null}
        onClose={() => !pending && setConfirm(null)}
        title={confirm?.kind === "mark" ? `Is ${confirm.item.refNo} the item of ${owner}?` : `Undo, and open ${report.refNo} again?`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)} disabled={pending}>
              Cancel
            </Button>
            <Button onClick={() => void save()} pending={pending} pendingLabel="Saving…">
              {confirm?.kind === "mark" ? `Yes, tell ${owner}` : "Undo"}
            </Button>
          </>
        }
      >
        {confirm?.kind === "mark" ? (
          <p>
            <b>{confirm.item.title}</b> is kept for {owner}, who sees a notice to come to the office. You can undo it.
          </p>
        ) : (
          <p>The notice of {owner} disappears, and the item is not kept any more.</p>
        )}
      </Dialog>

      {feedback && (
        <div ref={feedbackRef} tabIndex={-1} className="mb-3.5">
          <Alert variant={feedback.ok ? "success" : "error"}>{feedback.message}</Alert>
        </div>
      )}

      {found ? (
        <section className="panel do">
          <h2>{report.closed ? "Given back" : "Found"}</h2>
          <p className="mut">
            {report.closed ? `${owner} has the item again.` : `${owner} was told to come. Give it back on the page of the item.`}
          </p>
          <div className="cands">
            <ItemCard item={found} />
          </div>
          <div className="row mt">
            <Button href={`/staff/items/${found.id}`} variant={report.closed ? "secondary" : "primary"}>
              Open {found.refNo}
            </Button>
            {!report.closed && (
              <Button variant="secondary" onClick={() => setConfirm({ kind: "undo" })}>
                Undo
              </Button>
            )}
          </div>
        </section>
      ) : report.closed ? (
        <section className="panel do">
          <h2>This report is closed</h2>
          <p className="mut">There is nothing to do.</p>
        </section>
      ) : (
        <section className="panel do">
          <h2>Which item is it?</h2>
          <p className="mut">
            {candidates.length === 0
              ? "No item is stored now. When it comes, receive it first."
              : `${closest === 0 ? "No stored item is close to this report." : closest === 1 ? "The closest one comes first." : `The ${closest} closest come first.`} Choose a category or search, compare with the report, then press the right one.`}
          </p>
          {candidates.length > 0 && (
            <ItemPicker
              items={candidates}
              action={(item) => (
                <Button variant="secondary" aria-label={`Correct item: ${item.refNo}`} onClick={() => setConfirm({ kind: "mark", item })}>
                  Correct item
                </Button>
              )}
            />
          )}
        </section>
      )}
    </div>
  );
}
