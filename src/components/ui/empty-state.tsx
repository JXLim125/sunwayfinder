import type { ReactNode } from "react";

export interface EmptyStateProps {
  title: string;
  description?: string;
  /** Words only, for a list on green and for the staff lists. */
  plain?: boolean;
  /** It is the whole page, so its title is the h1. */
  page?: boolean;
  action?: ReactNode;
  className?: string;
}

/** What is empty, what to do next, and one button. With the open box, unless it is `plain`. */
export function EmptyState({
  title,
  description,
  plain = false,
  page = false,
  action,
  className = "",
}: EmptyStateProps) {
  const Title = page ? "h1" : "h2";
  return (
    <div className={[plain ? "nothing" : "empty", className].filter(Boolean).join(" ")}>
      {/* Lazy: React preloads every other <img> with the page and with a prefetched one, where it is mostly unused. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!plain && <img src="/art/empty.svg" alt="" width={240} height={214} loading="lazy" />}
      <Title>{title}</Title>
      {description && <p>{description}</p>}
      {action && (plain ? <div className="row">{action}</div> : action)}
    </div>
  );
}
