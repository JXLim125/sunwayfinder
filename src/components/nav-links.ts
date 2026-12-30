import type { IconName } from "./icon";

export interface NavLink {
  href: string;
  label: string;
}

/**
 * Home stands first: header-bar.tsx takes it alone for a visitor (hidden under 700 px in globals.css).
 * Every browser gets this file, so the way to the staff area is not in it: site-header.tsx sends that link to staff only.
 */
export const NAV_LINKS: (NavLink & { icon: IconName })[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/report", label: "Report", icon: "report" },
  { href: "/find", label: "Find my item", icon: "search" },
  { href: "/my-reports", label: "My reports", icon: "mine" },
];
