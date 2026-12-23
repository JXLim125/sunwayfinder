"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "../icon";
import { OneLine } from "../one-line";
import { SheetHead, usePopup } from "./popup";
import { useField, useValue, type BaseFieldProps } from "./use-field";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends BaseFieldProps {
  name?: string;
  options: readonly SelectOption[];
  /** With `value` the parent keeps the choice. Without it the field does, and starts with `defaultValue`. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Shown while nothing is chosen. Without it the first option is chosen, as in a browser. */
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}

/** The option that starts with the typed letters, from `from` on. The same letter again goes to the next one. */
export function typeahead(labels: readonly string[], from: number, typed: string): number {
  const text = typed.toLowerCase();
  const sameLetter = [...text].every((letter) => letter === text[0]);
  const wanted = sameLetter ? text[0] : text;
  const start = Math.max(from, 0) + (sameLetter ? 1 : 0);
  for (let i = 0; i < labels.length; i++) {
    const at = (start + i) % labels.length;
    if (labels[at].toLowerCase().startsWith(wanted)) return at;
  }
  return from;
}

/** Our own drop-down. The focus stays on the button, and the arrow keys move through the list. */
export function Select({
  options,
  value,
  defaultValue,
  onChange,
  placeholder,
  required,
  disabled,
  name,
  className = "",
  ...base
}: SelectProps) {
  const field = useField({ ...base, name });
  const [active, setActive] = useState(-1);
  const typed = useRef({ text: "", at: 0 });
  const fieldRef = useRef<HTMLButtonElement>(null);
  const { popupId, open, popupRef, popupProps } = usePopup(fieldRef, {
    onOpen: () => setActive(Math.max(chosen, 0)),
    // Safari does not focus a button that is pressed, and the keys need it.
    onOpened: () => fieldRef.current?.focus(),
  });
  const [kept, keep] = useValue(fieldRef, value, defaultValue ?? "", onChange);
  const found = options.findIndex((option) => option.value === kept);
  const chosen = found < 0 && placeholder === undefined && options.length > 0 ? 0 : found;
  const optionId = (index: number) => `${field.id}-${index}`;

  useEffect(() => {
    if (open) document.getElementById(`${field.id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, field.id]);

  function choose(index: number) {
    if (options[index]) {
      keep(options[index].value);
      field.clear();
    }
    popupRef.current?.hidePopover();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event;
    if (event.ctrlKey || event.metaKey || (event.altKey && key.length === 1)) return;
    const now = open ? active : Math.max(chosen, 0);
    const last = options.length - 1;
    const typing = event.timeStamp - typed.current.at < 700;

    if (open && (key === "Enter" || key === "Tab" || (key === " " && !typing))) {
      if (key !== "Tab") event.preventDefault();
      return choose(active);
    }
    let next: number;
    if (key === "ArrowDown") next = open ? Math.min(now + 1, last) : now;
    else if (key === "ArrowUp") next = open ? Math.max(now - 1, 0) : now;
    else if (key === "Home") next = 0;
    else if (key === "End") next = last;
    else if (key === "PageDown") next = Math.min(now + 8, last);
    else if (key === "PageUp") next = Math.max(now - 8, 0);
    else if (key.length === 1 && (key !== " " || typing)) {
      typed.current = { text: (typing ? typed.current.text : "") + key, at: event.timeStamp };
      next = typeahead(options.map((option) => option.label), now, typed.current.text);
    } else return;
    event.preventDefault();
    if (!open) popupRef.current?.showPopover();
    setActive(next);
  }

  return (
    <div className={`field ${className}`.trim()} {...field.frame}>
      <label
        id={`${field.id}-label`}
        htmlFor={field.id}
        onClick={(event) => {
          event.preventDefault(); // as with a native one, the label gives the focus and opens nothing
          fieldRef.current?.focus();
        }}
      >
        <OneLine>{base.label}</OneLine>
      </label>
      <button
        {...field.control}
        ref={fieldRef}
        type="button"
        tabIndex={0} // Safari goes with Tab only to buttons that say so
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${field.id}-list`}
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        aria-required={required}
        popoverTarget={popupId}
        disabled={disabled}
        className="select"
        onKeyDown={handleKeyDown}
      >
        <span className={chosen < 0 ? "mut" : undefined}>{options[chosen]?.label ?? placeholder}</span>
        <Icon name="down" size={20} />
      </button>
      {/* It posts the value. A text field, because the browser checks no `required` on type="hidden". */}
      <input
        hidden
        name={name}
        value={options[chosen]?.value ?? ""}
        onChange={() => {}}
        required={required}
        disabled={disabled}
      />
      <div ref={popupRef} {...popupProps} className="pop">
        <SheetHead popup={popupId}>{base.label}</SheetHead>
        <ul id={`${field.id}-list`} role="listbox" aria-labelledby={`${field.id}-label`}>
          {options.map((option, index) => (
            <li
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={index === chosen}
              data-active={(open && index === active) || undefined}
              onMouseDown={(event) => event.preventDefault()} // the focus stays on the button
              onClick={() => choose(index)}
            >
              <span>{option.label}</span>
              {index === chosen && <Icon name="tick" size={20} />}
            </li>
          ))}
        </ul>
      </div>
      {field.notes}
    </div>
  );
}
