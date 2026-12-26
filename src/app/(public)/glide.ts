import { flushSync } from "react-dom";

export const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  element.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block });
}

/** Moves focus without a sudden jump, then glides to the element if it is not fully on screen already. */
export function focusAndGlide(element: HTMLElement | null, block: ScrollLogicalPosition = "nearest") {
  if (!element) return;
  element.focus({ preventScroll: true });
  glide(element, block);
}

let dropCalm: (() => void) | null = null;
const CALM_IDLE_MS = 180;
const CALM_MAX_MS = 1600;
const INTERRUPT_EVENTS = ["wheel", "touchmove", "keydown"] as const;

/**
 * Closes a form, panel or fold without the one-frame scroll jump that happens when the page gets shorter.
 * Holds the page height while the window glides smoothly to where it will end, then lets the height go. It ends higher
 * when `focus` would else be above the screen. At once for a person who asks for less motion.
 */
export function calmClose(close: () => void, focus?: HTMLElement | null) {
  dropCalm?.();
  const html = document.documentElement;
  if (window.scrollY <= 0) {
    html.style.removeProperty("min-height");
    flushSync(close);
    focus?.focus({ preventScroll: true });
    return;
  }

  const bodyBefore = document.body.scrollHeight;
  html.style.minHeight = `${html.scrollHeight}px`;

  try {
    flushSync(close); // at once: behind a dialog that is still open nothing takes the focus
  } catch (error) {
    html.style.removeProperty("min-height");
    throw error;
  }
  focus?.focus({ preventScroll: true });

  let frame = 0;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let maxTimer: ReturnType<typeof setTimeout> | undefined;

  const currentMax = () => Math.max(0, document.body.scrollHeight - window.innerHeight);

  const end = () => {
    const y = Math.min(window.scrollY, currentMax());
    const rect = focus?.getBoundingClientRect();
    if (!rect || (rect.width === 0 && rect.height === 0)) return y;
    const bar = parseFloat(getComputedStyle(html).scrollPaddingTop) || 0;
    return Math.max(0, Math.min(y, Math.floor(rect.top + window.scrollY - bar)));
  };

  const drop = () => {
    cancelAnimationFrame(frame);
    clearTimeout(idleTimer);
    clearTimeout(maxTimer);
    window.removeEventListener("scroll", onScroll);
    for (const type of INTERRUPT_EVENTS) window.removeEventListener(type, scheduleSettle, true);
    if (dropCalm === drop) dropCalm = null;
  };

  const release = () => {
    drop();
    html.style.removeProperty("min-height");
  };

  const settle = () => {
    const max = currentMax();
    if (window.scrollY <= max) {
      release();
      return;
    }
    window.scrollTo({ top: max, behavior: "smooth" });
  };

  const scheduleSettle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(settle, CALM_IDLE_MS);
  };

  const onScroll = () => {
    if (window.scrollY <= currentMax()) {
      release();
      return;
    }
    html.style.minHeight = `${Math.ceil(window.scrollY + window.innerHeight)}px`;
    scheduleSettle();
  };

  dropCalm = drop;

  // The page can get shorter in steps: first a message goes, some frames later the form. So it waits until the height
  // rests, and lets go only after the last try.
  let tries = 6;
  let last = bodyBefore;
  const check = () => {
    const height = document.body.scrollHeight;
    const rests = height < bodyBefore && height === last;
    last = height;
    const top = end();
    const stays = window.scrollY <= top;
    if ((!rests || stays) && --tries > 0) {
      frame = requestAnimationFrame(check);
      return;
    }
    if (stays) {
      release();
      return;
    }
    if (reducedMotion()) {
      window.scrollTo({ top, behavior: "auto" });
      release();
      return;
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    for (const type of INTERRUPT_EVENTS) window.addEventListener(type, scheduleSettle, { passive: true, capture: true });
    maxTimer = setTimeout(release, CALM_MAX_MS);
    window.scrollTo({ top, behavior: "smooth" });
  };
  frame = requestAnimationFrame(check);
}
