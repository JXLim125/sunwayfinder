import type { IconName } from "./icon";

export interface NavLink {
  href: string;
  label: string;
}

/**
 * The menu of the site header. A visitor has it whole on a phone, and only Home on a computer (globals.css): the other
 * pages send to Log in and back. The staff area has its own menu (staff-frame.tsx). Every browser gets this file, so the
 * way to the staff area is not in it: site-header.tsx sends that link to staff only.
 */
export const NAV_LINKS: (NavLink & { icon: IconName })[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/report", label: "Report", icon: "report" },
  { href: "/find", label: "Find my item", icon: "search" },
  { href: "/my-reports", label: "My reports", icon: "mine" },
];
