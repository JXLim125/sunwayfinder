import Link from "@/components/link";

/** Turns a list around. It stands beside the title of every list, and starts at page 1. */
export function OrderLinks({
  latest,
  href,
  byReport = false,
}: {
  latest: boolean;
  href: (latest: boolean) => string;
  byReport?: boolean;
}) {
  return (
    <nav className="order" aria-label="Order of the list">
      <span className="order-label" aria-hidden="true">
        Sorted by:
      </span>
      <div className="order-group">
        {[false, true].map((turned) => (
          <Link key={String(turned)} href={href(turned)} scroll={false} aria-current={turned === latest || undefined}>
            {turned ? (byReport ? "Latest report" : "Latest") : byReport ? "Earliest report" : "Earliest"}
          </Link>
        ))}
      </div>
    </nav>
  );
}
