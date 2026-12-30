export interface LoginReason {
  reason: string;
  back?: { href: string; label: string };
}

/** Why the person has to log in, for the address in ?next=, and the way back when that is an item. */
export function loginReason(next: string | null): LoginReason | null {
  const page = next?.split("?")[0] ?? "";
  if (page === "/report") return { reason: "Log in to report an item." };
  if (page === "/find") return { reason: "Log in to find your item by photo." };
  if (/^\/my-reports(\/|$)/.test(page)) return { reason: "Log in to see your reports." };
  const [, refNo] = /^\/items\/(F-\d+)$/i.exec(page) ?? [];
  if (!next || !refNo) return null;
  return { reason: "Log in to ask for this item.", back: { href: next, label: `Back to ${refNo.toUpperCase()}` } };
}

/** Where a visitor who presses a link to a page in (member) ends: at Log in, with the way back. Null for other pages. */
export const loginInPlaceOf = (href: string) =>
  /^\/(report|find|my-reports)(?=[/?#]|$)/.test(href) ? `/login?next=${encodeURIComponent(href)}` : null;
