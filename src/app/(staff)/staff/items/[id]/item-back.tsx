"use client";

import { Icon } from "@/components/icon";
import Link from "@/components/link";
import { useOrigin } from "@/components/staff-back";

/**
 * When opened from Hand in ("Correct item" -> ?receive=1) and no other origin was saved,
 * keep "Hand in" instead of falling back to "All items".
 */
export function resolveItemBack(
  origin: { href: string; label: string },
  fromHandIn: boolean
): { href: string; label: string } {
  if (fromHandIn && origin.href === "/staff/items") {
    return { href: "/staff/report", label: "Hand in" };
  }
  return origin;
}

/** The way back from one item of the staff area. */
export function ItemBack({ path, fromHandIn }: { path: string; fromHandIn: boolean }) {
  const origin = useOrigin(path);
  const resolved = resolveItemBack({ href: origin.link.href, label: origin.label }, fromHandIn);
  const link = resolved.href === origin.link.href ? origin.link : { href: resolved.href, scroll: false };
  return (
    <p>
      <Link {...link} className="back">
        <Icon name="back" size={20} />
        {resolved.label}
      </Link>
    </p>
  );
}
