// The address of the item or the report that was opened from a list, so that its Back link can go back in the history
// and the list stands where it was. In memory only: after a reload the link opens the list anew.
let opened: string | null = null;

export const openedFromList = (path: string | null) => void (opened = path);
export const cameFromList = (path: string) => opened === path;

// /report shows a new report after it is saved, but its address opens an empty form. So the way back is the report.
let saved: string | null = null;

export const showsSaved = (refNo: string | null) => void (saved = refNo);

const ORIGIN = "item-from:";
const LIST = { href: "/", label: "Back to the list" };

const ORIGINS: [RegExp, string | ((ref: string) => string), boolean?][] = [
  [/^\/$/, LIST.label],
  [/^\/my-reports$/, "Back to My reports"],
  [/^\/find$/, "Back to Find my item"],
  [/^\/my-reports\/([FL]-\d+)$/i, (ref) => `Back to report ${ref.toUpperCase()}`],
  [/^\/my-reports\/([FL]-\d+)\/edit$/i, (ref) => `Back to edit ${ref.toUpperCase()}`, true],
  [/^\/items\/(F-\d+)$/i, (ref) => `Back to ${ref.toUpperCase()}`, true],
  [/^\/report$/, "Back to Report an item", true],
  [/^\/login$/, "Back to Log in", true],
];

/**
 * Keeps in this tab from which page an item or Privacy was opened, for its Back link, also after a reload. Every Link
 * of the site calls it, so no page can forget it. A step inside the same page ("This is mine") changes nothing, and
 * returning from Privacy or Log in to an item keeps the item's own origin so the two never make a circle.
 */
export function rememberItemOrigin(to: string, from: string) {
  if (saved && from.split("?")[0] === "/report") from = `/my-reports/${saved}`;
  const [page] = from.split("?");
  const report = /^\/my-reports\/[FL]-\d+(?=$|[?#])/.exec(to)?.[0];
  if (report) return openedFromList(page === "/my-reports" ? report : null);
  const target = /^\/(?:items\/F-\d+|privacy)(?=$|[?#])/i.exec(to)?.[0];
  if (!target || page === target) return;
  if (target !== "/privacy") {
    if (page === "/privacy" || page === "/login") return;
    openedFromList(page === "/" || page === "/find" ? target : null); // null: opened from another page, not a list
  }
  try {
    sessionStorage.setItem(ORIGIN + target, from);
  } catch {}
}

/** Reads the kept origin for `key` from this tab, or the browser's referrer when the page was opened in a new tab. */
export function readFrom(key: string): string | null {
  try {
    const kept = sessionStorage.getItem(key);
    if (kept) return kept;
  } catch {}
  try {
    const before = document.referrer ? new URL(document.referrer) : null;
    return before && before.origin === location.origin ? before.pathname + before.search : null;
  } catch {
    return null;
  }
}

export const readItemOrigin = (path: string) => readFrom(ORIGIN + path);

/** Where the person came from to this item or Privacy page. Only safe in-site pages count. A report has only its list. */
export function itemOriginOf(path: string, from: string | null): { href: string; label: string } {
  if (path.startsWith("/my-reports/")) return { href: "/my-reports", label: "My reports" };
  if (!from) return LIST;
  const page = from.split("?")[0];
  const privacy = path === "/privacy";
  for (const [pattern, label, privacyOnly] of ORIGINS) {
    if (privacyOnly && !privacy) continue;
    const match = pattern.exec(page);
    if (match) return { href: from, label: typeof label === "string" ? label : label(match[1]) };
  }
  return LIST;
}
