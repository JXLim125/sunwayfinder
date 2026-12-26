"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** A new one for every page, so that it does not travel over the screen when the pages have different lengths. */
export function FooterFrame({ children }: { children: ReactNode }) {
  return (
    <footer key={usePathname()} className="wrap">
      {children}
    </footer>
  );
}
