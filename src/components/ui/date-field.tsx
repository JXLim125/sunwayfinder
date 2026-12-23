"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Icon } from "../icon";
import { clampDay, dateProblem, monthWeeks, moveDay, readDate, showDate, todayInCampus, type DayLimits } from "./calendar";
import { Glyph, SheetHead, usePopup } from "./popup";
import { useField, useValue, type BaseFieldProps } from "./use-field";

export interface DateFieldProps extends BaseFieldProps, DayLimits {
  name?: string;
  /** "2026-12-21", or the typed text while it is not a date. The form posts the same. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
}

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const inWords = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", ...options });

/** A date that is typed, or picked from a small calendar. */
export function DateField({
  name,
  value,
  defaultValue = "",
  onChange,
  min,
  max,
  required,
  disabled,
  className = "",
  ...base
}: DateFieldProps) {
  const limits = { min, max };
  const field = useField({ ...base, name });
  const inputRef = useRef<HTMLInputElement>(null);
  const [kept, keep] = useValue(inputRef, value, defaultValue, onChange);
  // The letters stay as they are typed. When the field is left, or the parent gives another date, it shows that date.
  const [draft, setDraft] = useState<{ text: string; value: string } | null>(null);
  const problem = dateProblem(kept, limits);

  useEffect(() => inputRef.current?.setCustomValidity(problem), [problem]);

  const [day, setDay] = useState("");
  const fieldRef = useRef<HTMLDivElement>(null);
  const { popupId, open, popupRef, popupProps } = usePopup(fieldRef, {
    onOpen: () => setDay(clampDay(readDate(kept) ?? todayInCampus(), limits)),
    onOpened: focusDay,
  });

  function focusDay() {
    popupRef.current?.querySelector<HTMLElement>("[role=gridcell] [tabindex='0']")?.focus();
  }

  function handleKeyDown(event: KeyboardEvent) {
    const next = moveDay(day, event.key, limits);
    if (!next || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    flushSync(() => setDay(next));
    focusDay();
  }

  function pick(picked: string) {
    keep(picked);
    setDraft(null);
    field.clear();
    popupRef.current?.hidePopover();
    // Not the text field: that would open the keyboard of a phone.
    fieldRef.current?.querySelector("button")?.focus();
  }

  const step = (key: "PageUp" | "PageDown", words: string) => {
    const next = day && moveDay(day, key, limits)!;
    const off = next.slice(0, 7) === day.slice(0, 7);
    return (
      <button type="button" className="step" aria-label={words} aria-disabled={off} onClick={() => setDay(next)}>
        <Icon name={key === "PageUp" ? "back" : "next"} size={22} />
      </button>
    );
  };

  return (
    <div className={`field ${className}`.trim()} {...field.frame}>
      <label htmlFor={field.id}>{base.label}</label>
      <div className="with-btn" ref={fieldRef}>
        <input
          {...field.control}
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/YYYY"
          value={draft?.value === kept ? draft.text : showDate(kept)}
          required={required}
          disabled={disabled}
          onChange={(event) => {
            const text = event.target.value;
            const next = readDate(text) ?? text;
            setDraft({ text, value: next });
            keep(next);
          }}
          onBlur={() => setDraft(null)}
        />
        <button
          type="button"
          tabIndex={0} // Safari goes with Tab only to buttons that say so
          popoverTarget={popupId}
          disabled={disabled}
          aria-label={`${base.label}: open the calendar`}
        >
          <Glyph name="calendar" size={22} />
        </button>
      </div>
      <input type="hidden" name={name} value={kept} disabled={disabled} />
      <div ref={popupRef} {...popupProps} className="pop cal" role="dialog" aria-label={base.label}>
        <SheetHead popup={popupId}>{base.label}</SheetHead>
        {open && (
          <>
            <div className="cal-h">
              {step("PageUp", "Month before")}
              <b aria-live="polite">{inWords(day, { month: "long", year: "numeric" })}</b>
              {step("PageDown", "Next month")}
            </div>
            <div role="grid" aria-label={inWords(day, { month: "long", year: "numeric" })} onKeyDown={handleKeyDown}>
              <div role="row">
                {WEEKDAYS.map((name) => (
                  <span key={name} role="columnheader" aria-label={name}>
                    {name.slice(0, 2)}
                  </span>
                ))}
              </div>
              {monthWeeks(day).map((week, row) => (
                <div role="row" key={row}>
                  {week.map((date, column) => (
                    <span role="gridcell" key={column} aria-selected={date !== null && date === kept}>
                      {date && (
                        <button
                          type="button"
                          tabIndex={date === day ? 0 : -1}
                          aria-label={inWords(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                          aria-current={date === todayInCampus() ? "date" : undefined}
                          disabled={clampDay(date, limits) !== date}
                          onClick={() => pick(date)}
                        >
                          {Number(date.slice(8))}
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      {field.notes}
    </div>
  );
}
