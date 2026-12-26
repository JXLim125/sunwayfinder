"use client";

import Link from "@/components/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/icon";
import { cameFromList, itemOriginOf, openedFromList, readItemOrigin } from "../../from-list";

const never = () => () => {};

export function BackToList() {
  const router = useRouter();
  const path = usePathname();
  const [came] = useState(() => cameFromList(path));
  useEffect(() => openedFromList(null), []);
  // Server and initial hydration both see no origin so hydration never mismatches.
  const from = useSyncExternalStore(never, () => readItemOrigin(path), () => null);
  const origin = itemOriginOf(path, from);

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
