"use client";

import { useEffect, useRef, type FocusEvent, type ReactNode } from "react";

export function chipScrollDelta(
  chip: { left: number; right: number },
  row: { left: number; right: number; scrollWidth: number; clientWidth: number; padLeft: number; padRight: number }
): number {
  if (row.scrollWidth <= row.clientWidth) return 0;
  const minLeft = row.left + row.padLeft;
  const maxRight = row.right - row.padRight;
  if (chip.left < minLeft || chip.right - chip.left > maxRight - minLeft) {
    return chip.left - minLeft;
  }
  if (chip.right > maxRight) {
    return chip.right - maxRight;
  }
  return 0;
}

/** On a phone the buttons are one row that scrolls sideways. This brings the chosen or focused one into view. */
export function ChipRow({ label, chosen, children }: { label: string; chosen: string | null; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = ref.current;
    const chip = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !chip) return;
    row.scrollLeft += chip.getBoundingClientRect().left - row.getBoundingClientRect().left - parseFloat(getComputedStyle(row).paddingLeft);
  }, [chosen]);

  function onFocus(event: FocusEvent<HTMLElement>) {
    const row = ref.current;
    const chip = event.target instanceof HTMLElement ? event.target.closest("a, button") : null;
    if (!row || !chip || !row.contains(chip)) return;
    const style = getComputedStyle(row);
    const rowRect = row.getBoundingClientRect();
    const delta = chipScrollDelta(chip.getBoundingClientRect(), {
      left: rowRect.left,
      right: rowRect.right,
      scrollWidth: row.scrollWidth,
      clientWidth: row.clientWidth,
      padLeft: parseFloat(style.scrollPaddingInlineStart) || parseFloat(style.paddingLeft) || 0,
      padRight: parseFloat(style.scrollPaddingInlineEnd) || parseFloat(style.paddingRight) || 0,
    });
    if (delta !== 0) row.scrollLeft += delta;
  }

  return (
    <nav ref={ref} className="chips" aria-label={label} onFocus={onFocus}>
      {children}
    </nav>
  );
}
