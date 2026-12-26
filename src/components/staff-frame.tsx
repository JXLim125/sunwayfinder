"use client";

import Link from "./link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LogoutButton } from "@/app/logout/logout-button";
import { areaOf } from "@/lib/supabase/area";
import type { Role } from "@/lib/types";
import { Swap, useGoing } from "./going";
import { Icon, type IconName } from "./icon";
import { Logo } from "./logo";
import { MoreShapes } from "./more-shapes";
import { rememberOrigin, restorePlace } from "./staff-back";

// One order at every size. On a phone the first four stand in the bar and the rest behind "More".
const BAR = [
  { href: "/staff", label: "To do", icon: "todo" },
  { href: "/staff/report", label: "Hand in", icon: "box" },
  { href: "/staff/shelf", label: "Shelf", icon: "shelf" },
  { href: "/staff/items", label: "All items", icon: "list" },
] as const;
const MORE_STAFF = [
  { href: "/staff/lost", label: "Lost reports", icon: "lost" },
  { href: "/staff/activity", label: "History", icon: "clock" },
] as const;
const ADMIN = [{ href: "/staff/settings", label: "Settings", icon: "settings" }] as const;

export interface StaffFrameProps {
  profile: { fullName: string; role: Role };
  /** The address of the public site, for "Public site". From the server: this file goes to every browser. */
  publicSite: string | null;
  /** The number on "To do". It comes later than the menu, so that no page waits for it. */
  todo: ReactNode;
  children: ReactNode;
}

/**
 * The frame of every staff page: a bar at the bottom of a phone, a rail on a tablet, a side menu on a laptop.
 * It stays while the pages change. It only shows links: each page still checks the role itself.
 */
export function StaffFrame({ profile, publicSite, todo, children }: StaffFrameProps) {
  const more = useRef<HTMLUListElement>(null);
  const { to } = useGoing();
  const here = usePathname();
  // A page of the public side. It has no staff menu, so the menu goes with the press.
  const leaves = to !== null && areaOf(to.path) === "member";
  const path = to && !leaves ? to.path : here;
  // One item or one lost report belongs to its list in the menu, also when people come to it from another page.
  const current = /^\/staff\/(items|lost)(?=\/)/.exec(path)?.[0] ?? path;
  const admin = profile.role === "admin";
  useEffect(restorePlace, [here]);

  const item = ({ href, label, icon }: { href: string; label: string; icon: IconName }) => (
    <li key={href}>
      <Link menu href={href} aria-current={href === current ? "page" : undefined}>
        <Icon name={icon} />
        <span>{label}</span>
        {href === "/staff" && todo}
      </Link>
    </li>
  );

  return (
    <>
      <MoreShapes />
      <div className={leaves ? "staff" : "staff staffed"} hidden={leaves}>
        <a href="#staff-content" className="skip">
          Skip to main content
        </a>
        <header className="side">
          <Logo href="/staff" />
          <nav aria-label="Staff menu">
            <ul className="main4">
              {BAR.map(item)}
              <li className="morebtn">
                <button
                  type="button"
                  popoverTarget="staff-more"
                  aria-current={[...MORE_STAFF, ...ADMIN].some(({ href }) => href === current) || undefined}
                >
                  <Icon name="more" />
                  <span>More</span>
                </button>
              </li>
            </ul>
            <ul
              ref={more}
              id="staff-more"
              className="more"
              popover="auto"
              // A press on a link does not load a new document here, so the menu has to close by itself.
              onClick={() => more.current?.matches(":popover-open") && more.current.hidePopover()}
            >
              {MORE_STAFF.map(item)}
              {admin && ADMIN.map(item)}
              {publicSite && (
                <li>
                  <a href={publicSite} target="_blank" rel="noopener noreferrer">
                    <Icon name="home" />
                    <span>
                      Public site<span className="sr"> (opens in a new tab)</span>
                    </span>
                  </a>
                </li>
              )}
            </ul>
          </nav>
          <p className="who">
            {profile.fullName}
            <span>{admin ? "Admin" : "Security"}</span>
          </p>
          <LogoutButton />
        </header>
        <main
          id="staff-content"
          className="staff-main"
          onClickCapture={(event) => {
            const link = (event.target as Element).closest("a[href]") as HTMLAnchorElement | null;
            if (link) rememberOrigin(link.pathname, location.pathname + location.search, window.scrollY);
          }}
        >
          <div className="wrap">
            <Swap off={leaves}>{children}</Swap>
          </div>
        </main>
      </div>
      {leaves && (
        <main id="main-content">
          <Swap />
        </main>
      )}
    </>
  );
}

const COUNTED = "todo-counted";

/** The count in the menu. The menu is not read again with every page, so the page To do corrects it (TodoCounted). */
export function TodoCount({ read }: { read: { count: number } }) {
  const [newer, setNewer] = useState<{ than: object; count: number } | null>(null);
  useEffect(() => {
    const listen = (event: Event) => setNewer({ than: read, count: (event as CustomEvent<number>).detail });
    window.addEventListener(COUNTED, listen);
    return () => window.removeEventListener(COUNTED, listen);
  }, [read]);
  const count = newer?.than === read ? newer.count : read.count;
  if (count === 0) return null;
  return (
    <b>
      {count}
      <span className="sr"> open</span>
    </b>
  );
}

export function TodoCounted({ count }: { count: number }) {
  useEffect(() => void window.dispatchEvent(new CustomEvent(COUNTED, { detail: count })), [count]);
  return null;
}
