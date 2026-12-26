"use client";

import { useState, type ComponentType, type KeyboardEvent } from "react";
import type { CampusMapProps } from "@/components/campus-map";
import { Icon } from "@/components/icon";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useField } from "@/components/ui/use-field";
import { NOT_SURE_WHERE, suggestPlaces, tidyPlace } from "@/lib/places";
import { MAX_PLACE, missingPlace } from "./rules";

interface PlaceFieldProps {
  label: string;
  value: string;
  error?: string;
  /** The message when the place is empty: missingPlace(kind) of ./rules. */
  missing?: string;
  /** `picked`: from the map, so it is a whole place. */
  onChange: (place: string, picked?: boolean) => void;
}

/**
 * The place: typed, from the suggestions, or from the map. Not a <datalist>: that finds only the letters as they are
 * typed, so "uw 2" would not give "UW-2-5".
 */
export function PlaceField({ label, value, error, missing = missingPlace(null), onChange }: PlaceFieldProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [mapOpen, setMapOpen] = useState(false);
  const field = useField({
    id: "report-place",
    label,
    hint: "Type a room code or a name, or choose it on the map.",
    error,
    missing,
  });
  const options = open ? suggestPlaces(value) : [];

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function choose(place: string) {
    onChange(place);
    close();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return setOpen(true);
      if (options.length === 0) return;
      const last = options.length - 1;
      if (event.key === "ArrowDown") setActive(active >= last ? 0 : active + 1);
      else setActive(active <= 0 ? last : active - 1);
    } else if (options.length > 0 && event.key === "Enter") {
      event.preventDefault(); // it closes the list and does not send the report
      choose(options[active] ?? tidyPlace(value));
    } else if (options.length > 0 && event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }

  return (
    <div className="field" {...field.frame}>
      <label htmlFor={field.id}>{label}</label>
      <div className="rf-place">
        <div>
          <input
            {...field.control}
            name="place"
            placeholder="UW-2-5"
            required
            maxLength={MAX_PLACE}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={options.length > 0}
            aria-controls="report-place-list"
            aria-activedescendant={options[active] ? `report-place-${active}` : undefined}
            value={value}
            onChange={(event) => {
              onChange(event.target.value);
              setOpen(true);
              setActive(-1);
            }}
            onKeyDown={handleKeyDown}
            onBlur={() => {
              close();
              onChange(tidyPlace(value));
            }}
          />
          <ul id="report-place-list" role="listbox" aria-label="Places" hidden={options.length === 0} className="suggest">
            {options.map((place, index) => (
              <li
                key={place}
                id={`report-place-${index}`}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()} // the focus stays in the field
                onClick={() => choose(place)}
              >
                {place}
              </li>
            ))}
          </ul>
        </div>
        <Button variant="secondary" aria-label="Choose on the map" aria-haspopup="dialog" onClick={() => setMapOpen(true)}>
          <svg className="ic" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 21c-4-4.6-6.5-8-6.5-11a6.5 6.5 0 0 1 13 0c0 3-2.5 6.4-6.5 11ZM9.8 10a2.2 2.2 0 1 1 4.4 0 2.2 2.2 0 0 1-4.4 0Z" />
          </svg>
          Map
        </Button>
      </div>
      <button
        type="button"
        className="rf-unsure"
        aria-pressed={value === NOT_SURE_WHERE}
        onClick={() => {
          onChange(value === NOT_SURE_WHERE ? "" : NOT_SURE_WHERE, true);
          field.clear();
        }}
      >
        {value === NOT_SURE_WHERE && <Icon name="tick" size={18} />}
        {NOT_SURE_WHERE}
      </button>
      {field.notes}
      <p role="status" className="sr">
        {options.length > 0 ? `${options.length} suggestions` : ""}
      </p>
      <MapDialog
        open={mapOpen}
        title={label}
        value={value}
        onPick={(place) => {
          onChange(place, true);
          field.clear();
        }}
        onClose={() => setMapOpen(false)}
      />
    </div>
  );
}

let LoadedMap: ComponentType<CampusMapProps> | null = null;

/** The map is a large file, so it loads when it is opened. Without a connection the field still works. */
function MapDialog({ open, title, value, onPick, onClose }: {
  open: boolean;
  title: string;
  value: string;
  onPick: (place: string) => void;
  onClose: () => void;
}) {
  const [offer, setOffer] = useState("");
  // What was pressed on the map. Only the main button gives it to the field.
  const [pressed, setPressed] = useState<string | null>(null);
  const chosen = pressed ?? value;
  const place = offer || chosen;
  const close = () => {
    setPressed(null);
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      className="rf-map"
      actions={
        <Button
          variant={place ? "primary" : "secondary"}
          onClick={() => {
            if (place !== value) onPick(place);
            close();
          }}
        >
          {place ? `Use “${place}”` : "Type it instead"}
        </Button>
      }
    >
      {open && <LazyMap value={chosen} onPick={setPressed} onOffer={setOffer} />}
    </Dialog>
  );
}

function LazyMap(props: CampusMapProps) {
  const [state, setState] = useState<"start" | "ready" | "failed">(LoadedMap ? "ready" : "start");
  const load = () =>
    import("@/components/campus-map").then(
      (file) => {
        LoadedMap = file.CampusMap;
        setState("ready");
      },
      () => setState("failed")
    );
  if (state === "ready" && LoadedMap) return <LoadedMap {...props} />;
  if (state === "failed") {
    return (
      <Alert variant="error" title="The map did not load.">
        <p>Check your connection, or type the place.</p>
        <Button variant="secondary" size="sm" onClick={load}>
          Try again
        </Button>
      </Alert>
    );
  }
  return (
    <div ref={(element) => void (element && load())}>
      <p role="status" className="sr">
        Loading the map…
      </p>
      <Skeleton shape="block" height="min(60dvh, 420px)" />
    </div>
  );
}
