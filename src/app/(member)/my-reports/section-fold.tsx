"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export type FoldSection = "news" | "asked";

const neverChanges = () => () => {};

/** Per-person key so two students on a shared browser do not share open sections. */
export const foldKey = (userId: string, section: FoldSection) => `my-reports-fold:${userId || "member"}:${section}`;

/** The news sends it to the window with the number of an item, and "Items you asked for" shows that one. */
export const SHOW_ASKED = "show-asked";

export const bodyIdOf = (section: FoldSection) => `fold-${section}`;

export function readOpen(userId: string, section: FoldSection): boolean {
  try {
    return sessionStorage.getItem(foldKey(userId, section)) === "open";
  } catch {
    return false;
  }
}

export function keepOpen(userId: string, section: FoldSection, open: boolean): void {
  try {
    const key = foldKey(userId, section);
    if (open) sessionStorage.setItem(key, "open");
    else sessionStorage.removeItem(key);
  } catch {
    // Storage blocked: the page works, it only forgets within the tab.
  }
}

/**
 * Closed by default, remembers an open section in this tab per person, and opens when `forceOpen` is true on load
 * (or when `openNow` is called).
 */
export function useFold(userId: string, section: FoldSection, forceOpen = false) {
  const savedOpen = useSyncExternalStore(neverChanges, () => readOpen(userId, section), () => false);
  const mounted = useSyncExternalStore(neverChanges, () => true, () => false);
  const [initiallyForced] = useState(forceOpen);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);

  const open = choice !== null ? choice : initiallyForced || savedOpen;

  useEffect(() => {
    if (open && !savedOpen) keepOpen(userId, section, true);
  }, [open, savedOpen, userId, section]);

  function toggle() {
    const next = !open;
    setReady(true);
    setChoice(next);
    keepOpen(userId, section, next);
  }

  /** `calm` moves it open. Without it the page has its full height at once, for a glide to something inside. */
  function openNow(calm = false) {
    setReady(calm);
    setChoice(true);
  }

  return { open, ready, inert: mounted && !open, toggle, openNow };
}
