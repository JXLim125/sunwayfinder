"use client";

import { useState, type FormEvent } from "react";
import { PlaceField } from "@/components/report-fields/place-field";
import { FIRST_VALID_DATE } from "@/components/report-fields/rules";
import "@/components/report-fields/report-fields.css";
import { Button } from "@/components/ui/button";
import { ColourPicker } from "@/components/ui/colour-picker";
import { DateField } from "@/components/ui/date-field";
import { Field } from "@/components/ui/field";
import { NAME_MISSING } from "./item-rules";

export interface ItemFacts {
  category: string;
  itemName: string | null;
  colours: string[];
  brand: string | null;
  description: string | null;
  foundPlace: string;
  foundOn: string;
}

interface TypedFacts {
  item_name: string;
  colours: string[];
  brand: string;
  description: string;
  found_place: string;
  found_on: string;
}

const typedOf = (item: ItemFacts): TypedFacts => ({
  item_name: item.itemName ?? "",
  colours: item.colours,
  brand: item.brand ?? "",
  description: item.description ?? "",
  found_place: item.foundPlace,
  found_on: item.foundOn,
});

/** The names of the fields that are different now. Only those are saved. */
export function changedFacts(was: ItemFacts, now: TypedFacts): string[] {
  const before = typedOf(was);
  const same = (name: keyof TypedFacts) => String(before[name]).trim() === String(now[name]).trim();
  return (Object.keys(before) as (keyof TypedFacts)[]).filter((name) => !same(name));
}

/** Corrects what the finder wrote. The category has a row of its own, because it changes who sees the rest. */
export function EditForm({
  item,
  today,
  pending,
  busy,
  onSave,
}: {
  item: ItemFacts;
  today: string;
  pending: boolean;
  busy: boolean;
  onSave: (data: FormData) => void;
}) {
  const [place, setPlace] = useState(item.foundPlace);
  const [colours, setColours] = useState(item.colours);
  const [unchanged, setUnchanged] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!event.currentTarget.checkValidity()) return;
    const data = new FormData(event.currentTarget);
    data.set("found_place", place);
    const text = (name: string) => String(data.get(name) ?? "");
    const changed = changedFacts(item, {
      item_name: data.has("item_name") ? text("item_name") : (item.itemName ?? ""),
      colours: data.getAll("colours").map(String),
      brand: text("brand"),
      description: text("description"),
      found_place: place,
      found_on: text("found_on"),
    });
    setUnchanged(changed.length === 0);
    if (changed.length === 0) return;
    for (const name of changed) data.append("changed", name);
    onSave(data);
  }

  return (
    <form onSubmit={onSubmit} onInput={() => setUnchanged(false)} noValidate>
      {(item.category === "other" || item.itemName) && (
        <Field
          label="What is it?"
          name="item_name"
          defaultValue={item.itemName ?? ""}
          hint="For example: laptop charger. Up to 40 letters."
          maxLength={40}
          required={item.category === "other"}
          pattern={item.category === "other" ? ".*\\S.*" : undefined} // not only spaces
          missing={NAME_MISSING}
          wrong={NAME_MISSING}
          autoComplete="off"
        />
      )}
      <ColourPicker value={colours} onChange={setColours} />
      <Field label="Brand" name="brand" defaultValue={item.brand ?? ""} maxLength={60} autoComplete="off" />
      <Field as="textarea" label="Description" name="description" defaultValue={item.description ?? ""} maxLength={500} />
      <PlaceField label="Found at" value={place} onChange={setPlace} />
      <DateField
        label="Found on"
        name="found_on"
        defaultValue={item.foundOn}
        min={FIRST_VALID_DATE}
        max={today}
        required
        missing="Enter the day."
      />
      <div className="row">
        <Button type="submit" variant="secondary" pending={pending} pendingLabel="Saving…" disabled={busy}>
          Save details
        </Button>
        <span role="status">{unchanged ? "Nothing is changed yet." : ""}</span>
      </div>
    </form>
  );
}
