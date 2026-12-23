"use client";

import { useEffect, useRef } from "react";

let wanted = false;
/** The next list takes the focus, when nothing else has it. */
export const wantFocus = () => void (wanted = true);

/** The heading of the list. `at` is the address of the list. */
export function ListHeading({ at, children }: { at: string; children: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // "Next" is gone with the old list, and the search field gave its focus away. A category button keeps it.
    if (wanted && (!document.activeElement || document.activeElement === document.body)) ref.current?.focus({ preventScroll: true });
    wanted = false;
  }, [at]);
  return (
    <h2 ref={ref} id="items-heading" tabIndex={-1} aria-live="polite">
      {children}
    </h2>
  );
}
