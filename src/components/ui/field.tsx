"use client";

import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";
import { OneLine } from "../one-line";
import { SearchInput } from "./search-input";
import { useField, type BaseFieldProps as Shared } from "./use-field";

interface BaseFieldProps extends Shared {
  /** Our words when there is something in the field, but it is not right. */
  wrong?: string;
}

export type InputFieldProps = BaseFieldProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, keyof BaseFieldProps | "as"> & {
    as?: "input";
  };

export type TextareaFieldProps = BaseFieldProps &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, keyof BaseFieldProps | "as"> & {
    as: "textarea";
  };

export type CheckboxFieldProps = BaseFieldProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, keyof BaseFieldProps | "as" | "type"> & {
    as: "checkbox";
  };

export type FieldProps = InputFieldProps | TextareaFieldProps | CheckboxFieldProps;

/**
 * Form field with label, optional hint, and our own message (see useField).
 * For a choice, a date or a number there are Select, DateField and NumberField.
 */
export function Field({ label, hint, error, missing, wrong, id, className = "", ...rest }: FieldProps) {
  const isFile = rest.as !== "textarea" && rest.as !== "checkbox" && rest.type === "file";
  const field = useField({
    id,
    name: rest.name,
    label,
    hint,
    error,
    wrong,
    missing: missing ?? (rest.as === "checkbox" ? "Tick this box to go on." : isFile ? "Add a photo." : undefined),
  });

  let control: ReactNode;
  if (rest.as === "checkbox") {
    const { as: _as, ...input } = rest;
    void _as;
    control = (
      <label htmlFor={field.id} className="check">
        <input {...field.control} type="checkbox" {...input} />
        <span>
          <OneLine>{label}</OneLine>
        </span>
      </label>
    );
  } else if (rest.as === "textarea") {
    const { as: _as, rows = 3, ...textarea } = rest;
    void _as;
    control = <textarea {...field.control} rows={rows} {...textarea} />;
  } else {
    const { as: _as, ...input } = rest;
    void _as;
    if (input.type === "search") control = <SearchInput {...field.control} {...input} />;
    else if (isFile) {
      control = (
        <div className="file">
          {/* It lies over the words and cannot be seen, so a press and a dropped file still reach it. */}
          <input {...field.control} {...input} />
          <span className="btn sm" aria-hidden="true">
            Choose a photo
          </span>
          <span aria-hidden="true">No photo yet</span>
        </div>
      );
    } else control = <input {...field.control} {...input} />;
  }

  return (
    <div className={`field ${className}`.trim()} {...field.frame}>
      {rest.as !== "checkbox" && <label htmlFor={field.id}>{label}</label>}
      {control}
      {field.notes}
    </div>
  );
}
