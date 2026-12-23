"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useOptimistic, useRef, useTransition, type MouseEvent, type ReactNode } from "react";
import { useGoing } from "@/components/going";
import { offline } from "@/components/offline";
import { openedFromList } from "../from-list";
import { glide, inView } from "../glide";
import { buildPublicUrl, parsePublicSearchParams, type PublicQuery } from "../public-query";
import { GreyList } from "./grey-list";
import { Hero } from "./hero";
import { wantFocus } from "./list-heading";

type Press = Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">;

/** What a press on a link asks of the list, or null when the link leaves this page or opens a new tab. */
export function pressedQuery(press: Press, link: URL, origin: string): PublicQuery | null {
  if (press.button !== 0 || press.metaKey || press.ctrlKey || press.shiftKey || press.altKey) return null;
  return link.origin === origin && link.pathname === "/" ? readQuery(link.searchParams) : null;
}

const readQuery = (params: Pick<URLSearchParams, "get">) =>
  parsePublicSearchParams(Object.fromEntries(["q", "category", "page"].map((name) => [name, params.get(name) ?? undefined])));

/**
 * The list keeps its height from the press until the glide to its top is over. Else the page would get shorter under a
 * person who pressed "Next" at its end: an empty screen, and a jump in the glide.
 */
export const hold = (box: HTMLElement) => void (box.style.minHeight = `${box.getBoundingClientRect().height}px`);

const GLIDE_MS = 1000; // longer than the glide of any browser; who stops it is not there at the end

/** The new list is there: gives the height free at the top of the list, or after a second. Gives the stop. */
export function release(box: HTMLElement): () => void {
  const end = performance.now() + GLIDE_MS;
  let frame = 0;
  const look = () => {
    const top = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const there = Math.abs(box.getBoundingClientRect().top - top) < 2 || inView(box);
    if (there || performance.now() > end) box.style.minHeight = "";
    else frame = requestAnimationFrame(look);
  };
  look();
  return () => cancelAnimationFrame(frame);
}

/**
 * The hero and the green cabinet around the list. It stands in the layout, so that a search, a category or a page
 * changes only the list: the students and the search text stay as they are.
 */
export function Browse({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [query, show] = useOptimistic(readQuery(useSearchParams()));
  const cabinet = useRef<HTMLElement>(null);
  const { go } = useGoing();
  useEffect(() => (busy ? undefined : release(cabinet.current!)), [busy]);

  function open(next: PublicQuery) {
    if (offline()) return;
    wantFocus();
    hold(cabinet.current!);
    glide(cabinet.current, "start");
    go(buildPublicUrl(next));
    start(() => {
      show(next);
      router.push(buildPublicUrl(next), { scroll: false });
    });
  }

  // For every link in the cabinet: the categories, the pages, "Clear search" and "Try again".
  function onClickCapture(event: MouseEvent) {
    const link = (event.target as Element).closest("a[href]") as HTMLAnchorElement | null;
    if (!link) return;
    const next = pressedQuery(event, new URL(link.href), location.origin);
    if (!next) return openedFromList(link.pathname);
    event.preventDefault(); // <Link> then leaves it to us
    open(next);
  }

  return (
    <>
      <Hero query={query} onSearch={(q) => open(parsePublicSearchParams({ q, category: query.category ?? undefined }))} />
      <section
        ref={cabinet}
        className="cabinet"
        id="list"
        aria-labelledby="items-heading"
        data-busy={busy || undefined}
        onClickCapture={onClickCapture}
      >
        {busy && <GreyList query={query} />}
        {children}
      </section>
    </>
  );
}
