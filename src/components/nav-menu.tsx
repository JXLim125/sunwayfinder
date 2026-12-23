"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useGoing } from "./going";
import { Icon } from "./icon";
import Link, { recordPrefetch, STATIC_FORM_PATHS } from "./link";
import type { NAV_LINKS } from "./nav-links";

/** The page My reports sends this event to the window when it showed the new notices. */
export const NOTICES_READ = "notices-read";

/** The keyboard takes at least 190 px, the bars of Safari at most 120. `scale`: how far the page is zoomed in with two fingers. */
export const keyboardOpen = (page: number, seen: { height: number; scale: number }) => page - seen.height * seen.scale > 150;

export interface FormPrefetchOptions {
  member: boolean;
  here: string;
  readyState: DocumentReadyState;
  onLine: boolean;
  saveData: boolean;
  onLoad: (cb: () => void) => () => void;
  onIdle: (cb: () => void) => () => void;
  prefetch: (href: string, options: { kind: "full" }) => void;
}

/**
 * Prefetches /report and /find once when the first page is ready and the browser is idle, only for a logged-in person
 * and not on a saveData or offline connection.
 */
export function scheduleFormPrefetch(opts: FormPrefetchOptions): () => void {
  if (!opts.member || !opts.onLine || opts.saveData) return () => {};
  let cancelIdle: (() => void) | null = null;
  let cancelLoad: (() => void) | null = null;
  let done = false;

  const run = () => {
    if (done) return;
    done = true;
    for (const href of STATIC_FORM_PATHS) {
      if (href === opts.here) continue;
      recordPrefetch(href);
      opts.prefetch(href, { kind: "full" });
    }
  };
  const whenIdle = () => {
    cancelIdle = opts.onIdle(run);
  };

  if (opts.readyState === "complete") whenIdle();
  else cancelLoad = opts.onLoad(whenIdle);

  return () => {
    done = true;
    cancelLoad?.();
    cancelIdle?.();
  };
}

/**
 * In the browser, because the layout around it is not drawn again when the page changes. On a phone it is a bar at the
 * bottom with a drawing over each word (globals.css), else a row of words in the header.
 */
export function NavMenu({
  links,
  className,
  unread = 0,
  member = false,
}: {
  links: typeof NAV_LINKS;
  className?: string;
  unread?: number;
  member?: boolean;
}) {
  const here = usePathname();
  const path = useGoing().to?.path ?? here;
  const prefetchedForms = useRef(false);
  let router: ReturnType<typeof useRouter> | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- server unit tests render HeaderBar without AppRouterContext
    router = useRouter();
  } catch {}

  useEffect(() => {
    if (!member || prefetchedForms.current || !router?.prefetch) return;
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    const targetRouter = router;
    return scheduleFormPrefetch({
      member,
      here,
      readyState: document.readyState,
      onLine: navigator.onLine !== false,
      saveData: conn?.saveData === true,
      onLoad: (cb) => {
        window.addEventListener("load", cb, { once: true });
        return () => window.removeEventListener("load", cb);
      },
      onIdle: (cb) => {
        if (typeof window.requestIdleCallback === "function") {
          const id = window.requestIdleCallback(cb);
          return () => window.cancelIdleCallback(id);
        }
        const id = window.setTimeout(cb, 1);
        return () => window.clearTimeout(id);
      },
      prefetch: (href, options) => {
        prefetchedForms.current = true;
        targetRouter.prefetch(href, options);
      },
    });
  }, [member, here, router]);

  // The keyboard of a phone lies over the page without making it smaller. When the page is moved up for the field, the
  // bar would come up between the two, so it goes (globals.css). Not on focus alone: Android can close the keyboard and
  // leave the focus in the field, and then the menu would be missing.
  useEffect(() => {
    const seen = window.visualViewport;
    if (!seen) return;
    const { documentElement: page } = document;
    const look = () => void page.toggleAttribute("data-keyboard", keyboardOpen(page.clientHeight, seen));
    seen.addEventListener("resize", look);
    return () => {
      seen.removeEventListener("resize", look);
      page.removeAttribute("data-keyboard");
    };
  }, []);

  return (
    <nav aria-label="Main navigation" className={className}>
      {links.map(({ href, label, icon }) => (
        <Link key={href} menu href={href} aria-current={path === href ? "page" : path.startsWith(`${href}/`) || undefined}>
          <Icon name={icon} />
          <span>{label}</span>
          {href === "/my-reports" && <NewNotices count={unread} />}
        </Link>
      ))}
    </nav>
  );
}

/** It lies over the end of the word, on a phone over the drawing (globals.css), so nothing moves when the number comes. */
export function NewNotices({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="new-n">
      <b className="grid h-5 min-w-5 place-items-center rounded-full bg-fg px-1 text-[.8125rem] leading-none font-semibold tabular-nums text-surface-raised">
        <span aria-hidden="true">{count > 9 ? "9+" : count}</span>
        <span className="sr">{count === 1 ? ", 1 new notice" : `, ${count} new notices`}</span>
      </b>
    </span>
  );
}
