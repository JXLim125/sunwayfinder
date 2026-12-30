"use client";

import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ComponentProps, type PointerEvent } from "react";
import { useGoing } from "./going";
import { offline } from "./offline";
import { glide } from "@/app/(public)/glide";
import { loginInPlaceOf } from "@/app/login/login-reason";
import { rememberItemOrigin } from "@/app/(public)/from-list";
import { todayInKualaLumpur } from "@/components/report-fields/rules";

type Props = Omit<ComponentProps<typeof NextLink>, "href" | "prefetch" | "onNavigate"> & {
  href: string;
  /** An entry of a menu, or the logo: pressed on its own page, it glides to the top. */
  menu?: boolean;
};

/** A pointer that only passes over a link stays shorter than this. */
const MEANT_MS = 50;
/** A prefetched changing-content page older than this is refreshed on arrival so a page change shows the newest state. */
const PREFETCH_FRESH_MS = 3_000;
/** Matches next.config.ts staleTimes.static (300 s). */
const PREFETCH_CACHE_MS = 300_000;

/** Form pages that are identical for every logged-in person except today's date in Kuala Lumpur. */
export const STATIC_FORM_PATHS = ["/report", "/find"] as const;

/** Only public and member pages may prefetch; other areas always fetch fresh on navigation. */
const PUBLIC_PREFETCH_PATH =
  /^\/(?:$|[?#]|items\/|my-reports(?:\/|$|[?#])|report(?:$|[?#])|find(?:$|[?#])|privacy(?:$|[?#])|login(?:$|[?#]))/;

const prefetchedAt = new Map<string, number>();
const prefetchedDay = new Map<string, string>();
let staleHref: string | null = null;

function stripHash(href: string): string {
  const i = href.indexOf("#");
  return i === -1 ? href : href.slice(0, i);
}

export function isStaticFormPath(href: string): boolean {
  const path = stripHash(href).split("?")[0];
  return path === "/report" || path === "/find";
}

export function recordPrefetch(href: string) {
  const key = stripHash(href);
  const prev = prefetchedAt.get(key);
  const now = Date.now();
  if (prev === undefined || now - prev >= PREFETCH_CACHE_MS) {
    prefetchedAt.set(key, now);
    if (isStaticFormPath(key)) prefetchedDay.set(key, todayInKualaLumpur(new Date(now)));
  }
}

/** router.refresh() empties the memory of the router, so the times of the pages loaded ahead go with it. */
export function forgetPrefetches() {
  prefetchedAt.clear();
  prefetchedDay.clear();
  staleHref = null;
}

/** True once when the user just arrived via a link whose prefetched copy may be stale. */
export function consumeStaleHref(href: string): boolean {
  const key = stripHash(href);
  if (staleHref !== key) return false;
  staleHref = null;
  return true;
}

export function canPrefetch(href: string, target?: string, download?: string | boolean) {
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return false;
  if (target && target !== "_self") return false;
  if (download !== undefined && download !== false) return false;
  return PUBLIC_PREFETCH_PATH.test(href);
}

/**
 * The link of this site. A press is answered at once: the link is marked and the shape of the page comes (going.tsx).
 * Prefetching on touchstart/pointerdown is deliberately avoided: in Next.js 16 an in-flight prefetch is not reused by
 * the click that follows milliseconds later, causing 2-3 requests for one press. Instead, /report and /find are
 * prefetched once on idle for logged-in members (nav-menu.tsx), and desktop mouse hover prefetches public/member links
 * after 50 ms.
 */
export default function Link({ href, menu, scroll, onPointerEnter, onPointerLeave, ...props }: Props) {
  const { to, here, go } = useGoing();
  const router = useRouter();
  const stays = menu && href === here;
  const [meant, setMeant] = useState(false);
  const self = useRef<HTMLAnchorElement>(null);
  const timer = useRef(0);
  const allowPrefetch = canPrefetch(href, props.target, props.download);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <NextLink
      {...props}
      ref={self}
      href={href}
      prefetch={meant}
      scroll={stays ? false : scroll}
      data-going={to?.href === href || undefined}
      onNavigate={(event) => {
        // Chrome would show its own page in place of this one, and Safari the shape of a page that never comes.
        if (offline()) return event.preventDefault();
        // The header knows that nobody is logged in (header-bar.tsx). By way of the page itself, a visitor would see its
        // shape and then an empty page before Log in.
        const login = document.querySelector("header.top.public") && loginInPlaceOf(href);
        if (login) {
          event.preventDefault();
          go(login, self.current);
          router.push(login);
        } else {
          const key = stripHash(href);
          const at = prefetchedAt.get(key);
          if (at !== undefined) {
            const now = Date.now();
            const age = now - at;
            if (age < PREFETCH_CACHE_MS) {
              if (isStaticFormPath(key)) {
                const day = prefetchedDay.get(key);
                if (day !== undefined && day !== todayInKualaLumpur(new Date(now))) staleHref = key;
              } else if (age > PREFETCH_FRESH_MS) {
                staleHref = key;
              }
            }
          }
          // Before go(), which changes the address.
          rememberItemOrigin(href, location.pathname + location.search);
          go(href, self.current, scroll !== false && !href.includes("#"));
          if (stays) glide(document.body, "start");
        }
      }}
      onPointerEnter={(event: PointerEvent<HTMLAnchorElement>) => {
        onPointerEnter?.(event);
        if (!allowPrefetch || event.pointerType === "touch") return;
        timer.current = window.setTimeout(() => {
          recordPrefetch(href);
          setMeant(true);
        }, MEANT_MS);
      }}
      onPointerLeave={(event: PointerEvent<HTMLAnchorElement>) => {
        onPointerLeave?.(event);
        clearTimeout(timer.current);
        setMeant(false);
      }}
    />
  );
}
