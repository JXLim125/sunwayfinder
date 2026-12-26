"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { calmClose } from "@/app/(public)/glide";
import { Icon } from "@/components/icon";

/**
 * A row that opens. Closed, it shows the value of now on the right.
 * `open` opens it when that becomes true; staff can still close it.
 * `onClosed`: put back what was typed and not saved.
 */
export function Fold({
  icon,
  title,
  value,
  open = false,
  onClosed,
  children,
}: {
  icon: ReactNode;
  title: string;
  value: string;
  open?: boolean;
  onClosed?: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (open && ref.current) ref.current.open = true;
  }, [open]);
  return (
    // The id: staff-back.tsx opens it again after the way back.
    <details ref={ref} id={`fold-${title.replace(/\W+/g, "-")}`} className="fold">
      <summary
        // The browser opens it by itself. Enter and Space come here as a click too.
        onClick={(event) => {
          const row = ref.current;
          if (!row?.open) return;
          event.preventDefault();
          calmClose(() => {
            row.open = false;
            onClosed?.();
          });
        }}
      >
        {icon}
        <span>{title}</span>
        <em>{value}</em>
        <Icon name="down" size={20} />
      </summary>
      {children}
    </details>
  );
}
