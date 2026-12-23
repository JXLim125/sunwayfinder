"use client";

import Link from "@/components/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icon";
import { cameFromList, openedFromList, ORIGIN } from "../../from-list";

export { rememberItemOrigin } from "../../from-list";

const LIST = { href: "/", label: "Back to the list" };
const never = () => () => {};

function readItemOrigin(path: string): string | null {
  try {
    const kept = sessionStorage.getItem(ORIGIN + path);
    if (kept) return kept;
  } catch {}
  try {
    const before = document.referrer ? new URL(document.referrer) : null;
    return before && before.origin === location.origin ? before.pathname + before.search : null;
  } catch {
    return null;
  }
}

/** Where the person came from to this item page. Only safe in-site pages count. */
export function itemOriginOf(path: string, from = readItemOrigin(path)): { href: string; label: string } {
  if (!from || !from.startsWith("/") || from.startsWith("//")) return LIST;
  const page = from.split("?")[0];
  const report = /^\/my-reports\/([FL]-\d+)$/.exec(page);
  if (report) return { href: from, label: `Back to report ${report[1]}` };
  if (page === "/my-reports") return { href: from, label: "Back to My reports" };
  if (page === "/find") return { href: from, label: "Back to Find my item" };
  if (page === "/") return { href: from, label: LIST.label };
  return LIST;
}

export function BackToList() {
  const router = useRouter();
  const path = usePathname();
  const [came] = useState(() => cameFromList(path));
  useEffect(() => openedFromList(null), []);
  // Server and initial hydration both see LIST so hydration never mismatches.
  const from = useSyncExternalStore(never, () => readItemOrigin(path), () => null);
  const origin = came ? LIST : itemOriginOf(path, from);

  return (
    <Link
      href={origin.href}
      className="back"
      onClick={(event) => {
        if (!came || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        router.back();
      }}
    >
      <Icon name="back" size={20} />
      {origin.label}
    </Link>
  );
}
