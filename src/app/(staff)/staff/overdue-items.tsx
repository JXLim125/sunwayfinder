"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { focusAndGlide } from "@/app/(public)/glide";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { moveToBoxAction } from "./items/[id]/actions";
import { AllRow, ItemRow, Job, titleOf, type RowItem } from "./job";

export interface OverdueItem {
  item: RowItem;
  slotLabel: string;
  days: number;
}

const FORM = "move-oldest";

/**
 * The job "30 days or more", the oldest first. Keep it on the page when it is empty:
 * the message lives here, because a moved item leaves the list.
 */
export function OverdueItems({
  items,
  total,
  boxes,
  first,
}: {
  /** The ones to show. `total` counts all. */
  items: OverdueItem[];
  total: number;
  boxes: Array<{ id: number; label: string }>;
  first: boolean;
}) {
  const router = useRouter();
  const [move, setMove] = useState<OverdueItem | null>(null);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (feedback) focusAndGlide(feedbackRef.current);
  }, [feedback]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!move || pending) return;
    const data = new FormData(event.currentTarget);
    data.set("itemId", move.item.id);
    const boxLabel = boxes.find((box) => String(box.id) === data.get("box"))?.label ?? "the box";
    setPending(true);
    setFeedback(null);
    try {
      const result = await moveToBoxAction(data);
      setFeedback(
        result.ok
          ? { ok: true, message: `${move.item.ref_no} moved to ${boxLabel}. Slot ${move.slotLabel} is free.` }
          : { ok: false, message: result.error }
      );
    } catch {
      setFeedback({
        ok: false,
        message: "The answer did not arrive. Check whether the item was moved, then try again.",
      });
    } finally {
      setPending(false);
      setMove(null);
      router.refresh();
    }
  }

  return (
    <>
      {items.length > 0 && (
        <Job
          id="job-overdue"
          first={first}
          count={total}
          title="30 days or more"
          hint="Move these to a box to free the slot."
        >
          <ul className="rs">
            {items.map(({ item, slotLabel, days }) => (
              <ItemRow key={item.id} item={item} note={`Slot ${slotLabel}`} aside={`${days} days`} />
            ))}
            {total > items.length && <AllRow href="/staff/shelf" count={total} />}
          </ul>
          {boxes.length > 0 && (
            <Button variant={first ? "primary" : "secondary"} onClick={() => setMove(items[0])}>
              Move the oldest to a box
            </Button>
          )}
        </Job>
      )}

      {/* Before the message: a closing dialog gives the focus back, and then the message takes it. */}
      <Dialog
        open={move !== null}
        onClose={() => setMove(null)}
        title={move ? `Move ${move.item.ref_no} to a box?` : ""}
        actions={
          <>
            <Button variant="secondary" onClick={() => setMove(null)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" form={FORM} pending={pending} pendingLabel="Moving…">
              Move to box
            </Button>
          </>
        }
      >
        {move && (
          <form id={FORM} onSubmit={onSubmit} noValidate>
            <p>
              {titleOf(move.item)}, {move.days} days in slot <b className="code">{move.slotLabel}</b>. The slot becomes free.
            </p>
            <Select
              label="Box"
              name="box"
              options={boxes.map((box) => ({ value: String(box.id), label: box.label }))}
            />
          </form>
        )}
      </Dialog>

      {/* Above the jobs, where every staff page has its message. */}
      {feedback && (
        <div ref={feedbackRef} tabIndex={-1} className="-order-1 col-span-full">
          <Alert variant={feedback.ok ? "success" : "error"}>{feedback.message}</Alert>
        </div>
      )}
    </>
  );
}
