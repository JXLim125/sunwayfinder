"use client";

import {
  useEffect,
  useEffectEvent,
  useState,
  type FormEvent,
  type RefObject,
} from "react";
import { focusAndGlide } from "@/app/(public)/glide";
import { Icon } from "../icon";

/** What every field of a form has. */
export interface BaseFieldProps {
  label: string;
  hint?: string;
  /** The message of the server. It stands before the field's own message. */
  error?: string;
  /** Our words when the field is required and empty. */
  missing?: string;
  id?: string;
  className?: string;
}

function deriveId(id: string | undefined, name: string | undefined, label: string): string {
  if (id) return id;
  if (name) return `field-${name}`;
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `field-${slug || "control"}`;
}

export function problemText(
  validity: ValidityState,
  ownMessage: string,
  { label, missing, wrong }: { label: string; missing?: string; wrong?: string }
): string {
  if (validity.valueMissing) return missing ?? `Fill in “${label}”.`;
  if (validity.customError) return ownMessage;
  return wrong ?? `Check “${label}”.`;
}

/**
 * The ids, the marks and our own message of one field.
 *
 * A form has `noValidate` and asks `if (!event.currentTarget.checkValidity()) return;` in its submit.
 * The browser then tells each wrong field, which shows its message here, and the first one takes the focus.
 */
export function useField({
  id,
  name,
  label,
  hint,
  error,
  missing,
  wrong,
}: BaseFieldProps & { name?: string; wrong?: string }) {
  const controlId = deriveId(id, name, label);
  const [problem, setProblem] = useState("");
  const message = error || problem;
  const clear = () => setProblem("");
  return {
    id: controlId,
    clear,
    /** For the control that takes the focus. */
    control: {
      id: controlId,
      "aria-invalid": message ? true : undefined,
      "aria-describedby":
        [hint && `${controlId}-hint`, message && `${controlId}-error`].filter(Boolean).join(" ") || undefined,
    },
    /** For the element around the field. */
    frame: {
      onInput: clear,
      onInvalidCapture: (event: FormEvent<HTMLElement>) => {
        event.preventDefault(); // no bubble of the browser
        const input = event.target as HTMLInputElement;
        setProblem(problemText(input.validity, input.validationMessage, { label, missing, wrong }));
        if (input.form?.querySelector(":is(input,textarea):invalid") === input) {
          focusAndGlide(document.getElementById(controlId));
        }
      },
    },
    notes: (
      <>
        {hint && (
          <p id={`${controlId}-hint`} className="hint">
            {hint}
          </p>
        )}
        {message && (
          <p id={`${controlId}-error`} role="alert" className="err">
            <Icon name="error" size={18} />
            {message}
          </p>
        )}
      </>
    ),
  };
}

/** The value of the parent, or one that is kept here. A form that is reset gets the first one back. */
export function useValue<T>(
  inForm: RefObject<HTMLElement | null>,
  value: T | undefined,
  first: T,
  onChange?: (value: T) => void
): [T, (next: T) => void] {
  const [kept, setKept] = useState(first);
  const onReset = useEffectEvent(() => setKept(first));
  useEffect(() => {
    const form = inForm.current?.closest("form");
    form?.addEventListener("reset", onReset);
    return () => form?.removeEventListener("reset", onReset);
  }, [inForm]);
  return [
    value ?? kept,
    (next) => {
      setKept(next);
      onChange?.(next);
    },
  ];
}
