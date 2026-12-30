"use client";

import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { LogoutButton } from "@/app/logout/logout-button";
import { Button } from "@/components/ui/button";
import { useGoing } from "./going";
import { Live } from "./live";
import { Logo } from "./logo";
import { NAV_LINKS, type NavLink } from "./nav-links";
import { NavMenu } from "./nav-menu";

// In the browser, because the layout around it is not drawn again when the page changes.
// The four links, the name and Log out need 1000 px for one line; the design has room for the links alone from 700 px.
const TWO_LINES = { wrap: "min-[700px]:max-[999.98px]:flex-wrap", nav: "min-[700px]:max-[999.98px]:order-3 min-[700px]:max-[999.98px]:w-full" };
// With one more link (deskLink) it is 1060 px.
const WIDER = {
  wrap: "min-[1000px]:max-[1059.98px]:flex-wrap",
  nav: "min-[1000px]:max-[1059.98px]:order-3 min-[1000px]:max-[1059.98px]:w-full",
  name: "min-[1000px]:max-[1059.98px]:ml-auto",
};

interface HeaderBarProps {
  /** Null for a visitor, and empty while the name is still being read. */
  name: string | null;
  /** The person shown is a staff member: Log out ends the staff session. */
  desk?: boolean;
  /** The link to the staff site: only for staff, and only after the database said who it is. */
  deskLink?: NavLink;
  /** Pages with a menu or a login of their own. There the header does not show the person of the public pages. */
  beside?: string[];
}

// Every browser gets this file, so it names no other site: deskLink comes from the server (site-header.tsx).
export function HeaderBar({ name, desk = false, deskLink, beside = [] }: HeaderBarProps) {
  const here = usePathname();
  const path = useGoing().to?.path ?? here;
  const [unread, setUnread] = useState(0);
  // From the press on a link until the page is there, the header is that of the public side. So nothing blinks.
  const apart = [here, path].every((at) => beside.some((page) => at === page || at.startsWith(`${page}/`)));
  const who = apart ? null : name === null ? "visitor" : "member";
  const member = who === "member";
  return (
    <header className={member ? "top" : apart ? "top public behind" : "top public"}>
      <Suspense fallback={null}>
        <Live member={member} onUnread={setUnread} />
      </Suspense>
      <div className={member ? `wrap ${TWO_LINES.wrap} ${deskLink ? WIDER.wrap : ""}` : "wrap"}>
        <Logo href="/" />
        <NavMenu links={member ? NAV_LINKS : NAV_LINKS.slice(0, 1)} unread={member ? unread : 0} member={member} className={member ? `${TWO_LINES.nav} ${deskLink ? WIDER.nav : ""}` : undefined} />
        {member && deskLink && (
          // A new tab, so each site keeps its own tab (staff-frame.tsx does the same). On a phone an icon beside Log out
          // (.desk in globals.css). The label says the new tab.
          <a target="_blank" rel="noopener noreferrer" aria-label={`${deskLink.label} (opens in a new tab)`} className="desk" href={deskLink.href}>
            {deskLink.label}
          </a>
        )}
        {member && (
          <>
            {/* Not on a phone. From 1000 px it has a place of its own, so the menu does not move when the name comes. */}
            <p className={`max-[699.98px]:hidden min-w-0 flex-1 basis-0 truncate text-right text-[.9375rem] font-semibold min-[1000px]:w-44 min-[1000px]:flex-none min-[1000px]:text-base min-[1280px]:w-64 ${deskLink ? WIDER.name : ""}`}>
              {/* The made-up accounts are called "Aina Sample". */}
              {name && `Hi, ${name.replace(/ Sample$/, "")}`}
            </p>
            {/* When the student logs out and the staff member is shown, it has to be a new button: React throws the redirect
                of the log out in the old one, and there the whole page would start anew and lose "You are logged out". */}
            <LogoutButton key={desk ? "desk" : "student"} desk={desk} className="max-[699.98px]:[&_.btn]:px-2.5" />
          </>
        )}
        {who === "visitor" && (
          <Button href="/login" variant="secondary" size="sm">
            Log in
          </Button>
        )}
      </div>
    </header>
  );
}
