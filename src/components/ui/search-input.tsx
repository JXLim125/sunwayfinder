"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useRef, type InputHTMLAttributes, type MouseEvent } from "react";
import Link from "../link";
import { offline } from "../offline";
import { Glyph } from "./popup";

interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Shows the word "Clear" in place of the cross. */
  word?: boolean;
  /** For a page that shows the whole list itself. */
  onClear?: () => void;
}

/**
 * A search field with our own clear button, which is there only while the field has text (see globals.css). One press
 * empties the field and shows the list without the search. What else is chosen stays. It is a link, so it also works
 * without JavaScript, and Back brings the search back.
 */
export function SearchInput({ word = false, onClear, ...props }: SearchInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const path = usePathname();
  const rest = new URLSearchParams(useSearchParams()?.toString());
  rest.delete(props.name ?? "q");
  rest.delete("page");

  function clear(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    // Not from the router: while a search is on its way, only the address knows it.
    const searched = Boolean(new URLSearchParams(location.search).get(props.name ?? "q"));
    if (!searched || onClear || !navigator.onLine) event.preventDefault();
    if (searched && offline()) return;
    const input = ref.current!;
    input.setRangeText("", 0, input.value.length); // not `value = ""`: React would not see that change
    input.dispatchEvent(new Event("input", { bubbles: true }));
    if (!searched) input.focus();
    else {
      (document.activeElement as HTMLElement | null)?.blur(); // this button is gone now
      onClear?.();
    }
  }

  return (
    <span className="search">
      <input ref={ref} {...props} placeholder={props.placeholder || " "} type="search" />
      <Link
        href={`${path ?? ""}${rest.size > 0 ? `?${rest}` : ""}`}
        scroll={false}
        onClick={clear}
        className={word ? "word" : undefined}
        aria-label={word ? undefined : "Clear the search"}
      >
        {word ? "Clear" : <Glyph name="cross" size={20} />}
      </Link>
    </span>
  );
}
