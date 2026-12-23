"use client";

import { useEffect, useRef } from "react";
import { useField, useValue, type BaseFieldProps } from "./use-field";

interface NumberRules {
  min?: number;
  max?: number;
  /** Digits after the point. 0 is a whole number. */
  decimals?: number;
}

export interface NumberFieldProps extends BaseFieldProps, NumberRules {
  name?: string;
  /** The text as it is typed. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}

/** What is wrong with the text, or "". An empty field is not wrong here. A field with digits after the point is money. */
export function numberProblem(text: string, { min, max, decimals = 0 }: NumberRules): string {
  const money = decimals > 0;
  const example = money ? "Type an amount in ringgit, for example 12.50." : "Type a whole number, for example 12.";
  if (!text.trim()) return "";
  const [, after = ""] = /^-?\d+(?:\.(\d+))?$/.exec(text.trim()) ?? [null, null];
  if (after === null || (after && !money)) return example;
  if (after.length > decimals) return `Use at most ${decimals} digits after the point.`;
  const number = Number(text);
  if ((min === undefined || number >= min) && (max === undefined || number <= max)) return "";
  if (money) return max !== undefined && number > max ? "That amount is too large." : example;
  if (max === undefined) return `Enter ${min} or more.`;
  return min === undefined ? `Enter ${max} or less.` : `Enter a number from ${min} to ${max}.`;
}

/** A number without the arrows of the browser. */
export function NumberField({
  name,
  value,
  defaultValue = "",
  onChange,
  min,
  max,
  decimals = 0,
  placeholder,
  required,
  disabled,
  className = "",
  ...base
}: NumberFieldProps) {
  const field = useField({ ...base, name });
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useValue(inputRef, value, defaultValue, onChange);
  const problem = numberProblem(text, { min, max, decimals });

  useEffect(() => inputRef.current?.setCustomValidity(problem), [problem]);

  return (
    <div className={`field ${className}`.trim()} {...field.frame}>
      <label htmlFor={field.id}>{base.label}</label>
      <input
        {...field.control}
        ref={inputRef}
        type="text"
        inputMode={decimals > 0 ? "decimal" : "numeric"}
        autoComplete="off"
        name={name}
        value={text}
        // The number keys of some phones have a comma and no point.
        onChange={(event) => setText(decimals > 0 ? event.target.value.replace(",", ".") : event.target.value)}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
      />
      {field.notes}
    </div>
  );
}
