import type { ReactNode } from "react";

export interface CardProps {
  as?: "div" | "article" | "section" | "li";
  /** green: the large colour of a page. butter: light butter. */
  tone?: "green" | "butter";
  padding?: "none" | "sm" | "md";
  className?: string;
  children: ReactNode;
}

const PADDING_CLASSES = {
  none: "p-0",
  sm: "p-3",
  md: "",
};

/** A panel. It keeps its own space below, so panels need no gap between them. */
export function Card({
  as: Tag = "div",
  tone,
  padding = "md",
  className = "",
  children,
}: CardProps) {
  return (
    <Tag className={["panel", tone, PADDING_CLASSES[padding], className].filter(Boolean).join(" ")}>
      {children}
    </Tag>
  );
}
