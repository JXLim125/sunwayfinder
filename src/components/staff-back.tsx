"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { readFrom } from "@/app/(public)/from-list";
import { Icon } from "./icon";
import Link from "./link";
import { Button } from "./ui/button";

const LABELS = new Map([
  ["/staff", "To do"],
  ["/staff/report", "Hand in"],
  ["/staff/shelf", "Shelf"],
  ["/staff/items", "All items"],
  ["/staff/lost", "Lost reports"],
  ["/staff/activity", "History"],
]);
const KEY = "staff-from:";
const PLACE = "staff-from-y:";
const OPEN = "staff-from-open:";

/** Call it when a link is pressed, before the address changes. Kept in this tab, so it is there after a reload. */
export function rememberOrigin(to: string, from: string, y = 0) {
  if (!/^\/staff\/(items|lost)\/[^/?]+/.test(to)) return;
  const [path] = to.split("?");
  // From an item to its lost report and to the item again: that is the way back already, or it would run in a circle.
  if (readOrigin(from.split("?")[0])?.split("?")[0] === path) return;
  try {
    sessionStorage.setItem(KEY + path, from);
    sessionStorage.setItem(PLACE + path, String(y));
    const open = document.querySelectorAll("#staff-content :is(details[open], .rec:not([hidden]))");
    sessionStorage.setItem(OPEN + path, JSON.stringify([...open].map((row) => row.id)));
  } catch {} // no storage: the way back is the usual one
}

const readOrigin = (path: string) => readFrom(KEY + path);

/** Where the person came from to this item or lost report. Only a page of the staff menu, an item or a lost report counts. */
export function originOf(path: string, from = readOrigin(path)): { href: string; label: string } {
  const page = from?.split("?")[0] ?? "";
  const [, one] = /^\/staff\/(items|lost)\/[\w-]+$/.exec(page) ?? [];
  const label = LABELS.get(page) ?? (one && page !== path ? { items: "Item", lost: "Lost report" }[one] : undefined);
  if (from && label) return { href: from, label };
  const usual = path.startsWith("/staff/lost") ? "/staff/lost" : "/staff/items";
  return { href: usual, label: LABELS.get(usual)! };
}

let returning: { href: string; from: string } | null = null;

/** The page that was there before this one. */
let before: string | null = null;

/** After Back of the browser (going.tsx sets the mark). False on the server. */
const browserBack = () => typeof document !== "undefined" && document.documentElement.dataset.back !== undefined;

/** True while a page opens by one of the two ways back. */
export const comesBack = () => returning !== null || browserBack();

/** Call it when a new page is there. After the way back it stands where it stood before, with the same rows open. */
export function restorePlace() {
  const here = location.pathname + location.search;
  // Back of the browser to the page that this one was opened from is the way back too.
  const back = returning ?? (browserBack() && before && readOrigin(before) === here ? { href: here, from: before } : null);
  returning = null;
  before = location.pathname;
  if (!back || back.href.split("?")[0] !== location.pathname) return;
  let y = 0;
  let open: string[] = [];
  try {
    y = Number(sessionStorage.getItem(PLACE + back.from));
    open = JSON.parse(sessionStorage.getItem(OPEN + back.from) ?? "[]");
  } catch {}
  for (const id of open) {
    const row = document.getElementById(id);
    if (row instanceof HTMLDetailsElement) row.open = true;
    else document.querySelector<HTMLElement>(`[aria-controls="${id}"][aria-expanded=false]`)?.click();
  }
  // After React has opened the rows that were pressed here.
  queueMicrotask(() => {
    const links = document.querySelectorAll<HTMLElement>(`#staff-content a:is([href="${back.from}"], [href^="${back.from}?"])`);
    // Not the picture, which is for the pointer only, and not a link in a closed row.
    const link = [...links].find((one) => one.tabIndex >= 0 && one.getClientRects().length > 0);
    link?.scrollIntoView({ block: "nearest", behavior: "instant" }); // in a list that scrolls in its own box
    window.scrollTo({ top: y, behavior: "instant" });
    link?.focus({ preventScroll: true });
  });
}

const never = () => () => {};

/** The way back from this page: its name, and what a link to it needs. */
export function useOrigin(path: string) {
  // The server does not know it, so the first page of the browser says the same as the server.
  const from = useSyncExternalStore(never, () => readOrigin(path), () => null);
  const { href, label } = originOf(path, from);
  return { label, link: { href, scroll: false, onClick: () => void (returning = { href, from: path }) } };
}

/** On "Page not found": the list that this address belongs to. */
export function OpenList() {
  const { href, label } = originOf(usePathname(), null);
  return (
    <Button href={href} variant="secondary">
      Open {label}
    </Button>
  );
}

/** The way back from one item or one lost report of the staff area. */
export function StaffBack({ path }: { path: string }) {
  const { label, link } = useOrigin(path);
  return (
    <p>
      <Link {...link} className="back">
        <Icon name="back" size={20} />
        {label}
      </Link>
    </p>
  );
}
