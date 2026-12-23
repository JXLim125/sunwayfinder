import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

export interface BadgeProps {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}

export function Badge({
  tone = "neutral",
  className = "",
  children,
}: BadgeProps) {
  return <span className={["badge", tone, className].filter(Boolean).join(" ")}>{children}</span>;
}
