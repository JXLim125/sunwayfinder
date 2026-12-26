"use client";

import { useRef, useState } from "react";
import { BASIC_COLOURS, MAX_COLOUR_LENGTH, swatchOf } from "@/lib/colours";
import { Icon } from "../icon";
import { Button } from "./button";
import { Glyph } from "./popup";
import { useField, useValue } from "./use-field";

export interface ColourPickerProps {
  id?: string;
  name?: string;
  legend?: string;
  value?: string[];
  defaultValue?: string[];
  onChange?: (colours: string[]) => void;
  /** The text of a colour that is typed and not added yet. */
  defaultTyped?: string;
  onTyped?: (typed: string) => void;
  max?: number;
  error?: string;
}

/** Adds what was typed, all of it or nothing. The words stay as typed, only the extra spaces go. */
export function addColours(
  colours: string[],
  typed: string,
  max: number
): { colours: string[]; problem: string } {
  const words = typed.split(",").map((word) => word.trim().replace(/\s+/g, " ")).filter(Boolean);
  const refuse = (problem: string) => ({ colours, problem });
  if (words.length === 0) return refuse("Type a colour first.");
  const next = [...colours];
  for (const word of words) {
    if (!/^\p{L}[\p{L}\p{M} -]*$/u.test(word)) return refuse("Use only letters, for example “dark blue”.");
    if ([...word].length > MAX_COLOUR_LENGTH) return refuse(`A colour can have at most ${MAX_COLOUR_LENGTH} letters.`);
    const colour = BASIC_COLOURS.find((quick) => quick === word.toLowerCase()) ?? word;
    if (!next.some((other) => other.toLowerCase() === colour.toLowerCase())) next.push(colour);
  }
  if (next.length > max) return refuse(`You can choose at most ${max} colours. Remove one first.`);
  return { colours: next, problem: "" };
}

const isQuick = (colour: string) => (BASIC_COLOURS as readonly string[]).includes(colour);

/** 16 colours to press, and any other one to type. */
export function ColourPicker({
  id = "field-colours",
  name = "colours",
  legend,
  value,
  defaultValue = [],
  onChange,
  defaultTyped = "",
  onTyped,
  max = 5,
  error,
}: ColourPickerProps) {
  const frameRef = useRef<HTMLFieldSetElement>(null);
  const [colours, setColours] = useValue(frameRef, value, defaultValue, onChange);
  const [typed, setTyped] = useValue(frameRef, undefined, defaultTyped, onTyped);
  const [problem, setProblem] = useState("");
  const words = legend ?? `Colours (up to ${max})`;
  const field = useField({ id, label: words, error });
  const full = colours.length >= max;
  // A colour that was typed and not added yet is posted too, so it cannot get lost.
  const posted = typed.trim() ? addColours(colours, typed, max).colours : colours;

  function add() {
    const result = addColours(colours, typed, max);
    setProblem(result.problem);
    document.getElementById(`${id}-other`)?.focus();
    if (result.problem) return;
    setColours(result.colours);
    setTyped("");
  }

  function remove(colour: string) {
    setColours(colours.filter((other) => other !== colour));
    setProblem("");
    document.getElementById(`${id}-other`)?.focus(); // the pressed chip is gone
  }

  return (
    <fieldset
      ref={frameRef}
      className="cols-c"
      aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
    >
      <legend>{words}</legend>
      <p id={`${id}-hint`} className="hint" role="status">
        Selected: {colours.length} / {max}
      </p>
      {posted.map((colour) => (
        <input key={colour} type="hidden" name={name} value={colour} />
      ))}
      <div>
        {BASIC_COLOURS.map((colour, index) => {
          const checked = colours.includes(colour);
          return (
            <label key={colour}>
              <input
                id={index === 0 ? id : undefined}
                type="checkbox"
                value={colour}
                checked={checked}
                disabled={!checked && full}
                onChange={() => {
                  setProblem("");
                  setColours(checked ? colours.filter((other) => other !== colour) : [...colours, colour]);
                }}
              />
              <span>
                <i style={{ background: swatchOf(colour)! }} />
                {colour[0].toUpperCase() + colour.slice(1)}
              </span>
            </label>
          );
        })}
      </div>

      <div className="other-c field">
        <label htmlFor={`${id}-other`}>Another colour</label>
        <div>
          <input
            id={`${id}-other`}
            type="text"
            autoComplete="off"
            placeholder="Maroon…"
            value={typed}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${id}-other-error` : undefined}
            onChange={(event) => {
              setTyped(event.target.value);
              setProblem("");
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
              event.preventDefault(); // it adds the colour and does not send the form
              add();
            }}
          />
          <Button variant="secondary" onClick={add}>
            Add
          </Button>
        </div>
        {problem && (
          <p id={`${id}-other-error`} role="alert" className="err">
            <Icon name="error" size={18} />
            {problem}
          </p>
        )}
      </div>
      {colours.some((colour) => !isQuick(colour)) && (
        <ul className="chips-c">
          {colours
            .filter((colour) => !isQuick(colour))
            .map((colour) => (
              <li key={colour}>
                <button type="button" aria-label={`Remove ${colour}`} onClick={() => remove(colour)}>
                  {/* A colour that nobody knows keeps the stripes of the CSS. */}
                  <i style={{ background: swatchOf(colour) ?? undefined }} />
                  {colour}
                  <Glyph name="cross" size={18} />
                </button>
              </li>
            ))}
        </ul>
      )}
      {error && field.notes}
    </fieldset>
  );
}
