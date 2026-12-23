import { Button } from "./button";

/** Cuts a list into pages. `raw` is the page from the address: anything out of range gives the nearest page. */
export function pageOf(
  raw: string | string[] | undefined,
  total: number,
  size: number
): { page: number; pages: number; from: number; to: number } {
  const pages = Math.max(1, Math.ceil(total / size));
  const asked = Number.parseInt((Array.isArray(raw) ? raw[0] : raw) ?? "", 10) || 1;
  const page = Math.min(Math.max(asked, 1), pages);
  return { page, pages, from: (page - 1) * size, to: page * size };
}

export interface PagerProps {
  /** Names the list for a screen reader, for example "Item pages". */
  label: string;
  page: number;
  /** Leave it out when the total is not known, and give `hasNext`. */
  pages?: number;
  hasNext?: boolean;
  href: (page: number) => string;
}

/** "Previous", "Page 2 of 5" (or "Page 2") and "Next". Nothing when there is one page. */
export function Pager({ label, page, pages, hasNext = pages !== undefined && page < pages, href }: PagerProps) {
  if (pages === undefined ? page <= 1 && !hasNext : pages <= 1) return null;
  return (
    <nav aria-label={label} className="pages">
      <Step href={page > 1 ? href(page - 1) : undefined}>Previous</Step>
      <span>{pages === undefined ? `Page ${page}` : `Page ${page} of ${pages}`}</span>
      <Step href={hasNext ? href(page + 1) : undefined}>Next</Step>
    </nav>
  );
}

// At an end the button stays in its place, without an address.
function Step({ href, children }: { href?: string; children: string }) {
  if (href === undefined) {
    return (
      <a role="link" aria-disabled="true" className="btn sm">
        {children}
      </a>
    );
  }
  return (
    <Button href={href} variant="secondary" size="sm">
      {children}
    </Button>
  );
}
