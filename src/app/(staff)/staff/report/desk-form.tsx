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
  const [saved, setSaved] = useState<HandedIn | null>(null);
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

  const { freeSlots, oldestItem } = shelf;
  return (
    <ReportForm
      today={today}
      kind="found"
      submitLabel="Save and receive"
      fill={fillAtDeskAction}
      submit={handInAction}
      onSaved={setSaved}
    >
      {({ category, itemName, errors }) => {
        const mustCount = needsCash({ category, isCash: category === "other" && looksLikeMoney(itemName) });
        return (
          <div className="desk">
            <h2>Receive it</h2>
            <div className="two">
              {mustCount && (
                <NumberField
                  id="report-cash"
                  label="Cash counted (RM)"
                  hint="Type 0 if there is none."
                  name="cash"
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
                  key={freeSlots.map((slot) => slot.id).join()}
                  id="report-slot"
                  label="Shelf slot"
                  name="slot"
                  options={freeSlots.map((slot) => ({ value: String(slot.id), label: slot.label }))}
                  error={errors.slot}
                />
              ) : (
                oldestItem && (
                  <Select
                    label={`The shelf is full. Move ${oldestItem.ref_no} to`}
                    name="evictToBox"
                    required
                    missing="There is no box. Ask an admin."
                    options={boxes.map((box) => ({ value: String(box.id), label: box.label }))}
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
