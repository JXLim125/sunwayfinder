/** True when the element already fits inside the visible window, outside the fixed bars (scroll-padding). */
export function inView(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return true;
  const style = getComputedStyle(document.documentElement);
  const top = parseFloat(style.scrollPaddingTop) || 0;
  const bottom = parseFloat(style.scrollPaddingBottom) || 0;
  return rect.top >= top && rect.bottom <= window.innerHeight - bottom;
}

/** Brings an element into view: a calm move, or at once for a person who asks for less motion. Does nothing if already fully on screen. */
export function glide(element: Element | null, block: ScrollLogicalPosition) {
  if (!element || inView(element)) return;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ behavior: still ? "auto" : "smooth", block });
}

/** Moves focus without a sudden jump, then glides to the element if it is not fully on screen already. */
export function focusAndGlide(element: HTMLElement | null, block: ScrollLogicalPosition = "nearest") {
  if (!element) return;
  element.focus({ preventScroll: true });
  glide(element, block);
}
