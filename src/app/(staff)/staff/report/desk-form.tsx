"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { focusAndGlide } from "@/app/(public)/glide";
import { OneLine } from "@/components/one-line";
import { ReportForm } from "@/components/report-fields";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { NumberField } from "@/components/ui/number-field";
import { Select } from "@/components/ui/select";
import { looksLikeMoney, needsCash } from "../items/[id]/item-rules";
import type { ShelfSnapshot } from "../items/[id]/logic";
import { fillAtDeskAction, handInAction } from "./actions";
import type { HandedIn } from "./logic";

/** The fields of "Receive it" at the start. An empty slot or box is the first one of its list. */
const EMPTY = { cash: "", slot: "", box: "", swap: false };

/** The report and the receive step in one form. */
export function DeskForm({
  today,
  shelf,
  boxes,
}: {
  today: string;
  shelf: ShelfSnapshot;
  boxes: Array<{ id: number; label: string }>;
}) {
  const router = useRouter();
  const { freeSlots, oldestItem } = shelf;
  const shelfKey = freeSlots.map((slot) => slot.id).join() || (oldestItem?.ref_no ?? "");
  const start = { shelfKey, now: EMPTY, before: EMPTY, undone: 0 };
  const [saved, setSaved] = useState<HandedIn | null>(null);
  /** Kept here, with the values from right before the last fill: Undo puts these back, also when a field was gone. */
  const [receive, setReceive] = useState(start);
  const set = (patch: Partial<typeof EMPTY>) => setReceive((r) => ({ ...r, now: { ...r.now, ...patch } }));
  // Another shelf: what was chosen for the old one does not count, also not for Undo.
  if (receive.shelfKey !== shelfKey) {
    setReceive({
      ...receive,
      shelfKey,
      now: { ...EMPTY, cash: receive.now.cash },
      before: { ...EMPTY, cash: receive.before.cash },
    });
  }
  const { cash, slot, box, swap } = receive.now;
  const doneRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (saved) focusAndGlide(doneRef.current, "start");
  }, [saved]);

  if (saved) {
    return (
      <section ref={doneRef} tabIndex={-1} className="panel do outline-none">
        <h2>
          <OneLine>{saved.slot ? `Put it in slot ${saved.slot}` : `${saved.refNo} is saved, but not received yet`}</OneLine>
        </h2>
        {saved.slot ? (
          <p className="mut">
            {saved.refNo} is received. Everyone can find it now
            {saved.hasPhoto ? ". Its photo is blurred until AI has covered what is private." : "."}
          </p>
        ) : (
          <Alert variant="error">{saved.problem} Open the item and receive it there.</Alert>
        )}
        <div className="row mt">
          {saved.slot && (
            <Button
              onClick={() => {
                setSaved(null);
                setReceive(start);
                router.refresh(); // the next free slot
              }}
            >
              Hand in another item
            </Button>
          )}
          <Button href={`/staff/items/${saved.id}`} variant={saved.slot ? "secondary" : "primary"}>
            Open {saved.refNo}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <ReportForm
      today={today}
      kind="found"
      submitLabel="Save and receive"
      fill={fillAtDeskAction}
      submit={handInAction}
      onSaved={setSaved}
      onFill={() => setReceive((r) => ({ ...r, before: r.now }))}
      onUndo={() => setReceive((r) => ({ ...r, now: r.before, undone: r.undone + 1 }))}
    >
      {({ category, itemName, errors }) => {
        const mustCount = needsCash({ category, isCash: category === "other" && looksLikeMoney(itemName) });
        return (
          // A new key after Undo: a message about a value that is gone goes too.
          <div key={receive.undone} className="desk">
            <h2>Receive it</h2>
            <div className="two">
              {mustCount && (
                <NumberField
                  id="report-cash"
                  label="Cash counted (RM)"
                  hint="Type 0 if there is none."
                  name="cash"
                  value={cash}
                  onChange={(next) => set({ cash: next })}
                  decimals={2}
                  min={0}
                  max={99999999.99}
                  placeholder="0.00"
                  required
                  missing="Enter the cash. Type 0 if it is empty."
                  error={errors.cash}
                />
              )}
              {freeSlots.length > 0 ? (
                <Select
                  key={shelfKey}
                  id="report-slot"
                  label="Shelf slot"
                  name="slot"
                  value={slot}
                  onChange={(next) => set({ slot: next })}
                  options={freeSlots.map(({ id, label }) => ({ value: String(id), label }))}
                  error={errors.slot}
                />
              ) : (
                oldestItem && (
                  <Select
                    label={`The shelf is full. Move ${oldestItem.ref_no} to`}
                    name="evictToBox"
                    required
                    missing="There is no box. Ask an admin."
                    value={box}
                    onChange={(next) => set({ box: next })}
                    options={boxes.map(({ id, label }) => ({ value: String(id), label }))}
                  />
                )
              )}
            </div>
            {freeSlots.length === 0 &&
              (oldestItem ? (
                <>
                  <input type="hidden" name="slot" value={oldestItem.slot_id} />
                  <Field
                    as="checkbox"
                    name="swap"
                    checked={swap}
                    onChange={(e) => set({ swap: e.target.checked })}
                    required
                    missing="Tick this box to go on."
                    label={`Move ${oldestItem.ref_no} (${oldestItem.title}) to the box, and put this item in slot ${oldestItem.slot_label}.`}
                  />
                </>
              ) : (
                <Alert variant="error">The shelf has no slots. Ask an admin to check the shelf size.</Alert>
              ))}
          </div>
        );
      }}
    </ReportForm>
  );
}
