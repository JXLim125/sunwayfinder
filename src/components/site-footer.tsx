"use client";

import { usePathname } from "next/navigation";
import Link from "./link";

/** A new one for every page, so that it does not travel over the screen when the pages have different lengths. */
export function SiteFooter() {
  return (
    <footer key={usePathname()} className="wrap">
      <Link href="/privacy">Privacy</Link>
    </footer>
  );
}
