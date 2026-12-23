"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/components/icon";

/**
 * A row that opens. Closed, it shows the value of now on the right.
 * `open` opens it when that becomes true; staff can still close it.
 */
export function Fold({
  icon,
  title,
  value,
  open = false,
  children,
}: {
  icon: ReactNode;
  title: string;
  value: string;
  open?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (open && ref.current) ref.current.open = true;
  }, [open]);
  return (
    <details ref={ref} className="fold">
      <summary>
        {icon}
        <span>{title}</span>
        <em>{value}</em>
        <Icon name="down" size={20} />
      </summary>
      {children}
    </details>
  );
}
