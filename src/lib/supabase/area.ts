// Two people can be logged in in one browser: a student and a staff member. The address decides which one a page uses:
// staff pages only the staff session, all others the student, or the staff member when no student is there.
// Not for a file that every browser gets: it names the staff area.
export type Area = "member" | "staff";

/** src/proxy.ts puts the address of the page here, and overwrites what a visitor sends. Its matcher repeats the name. */
export const PATH_HEADER = "x-sf-path";

export const areaOf = (path: string): Area => (/^\/(login\/)?staff(?=[/?]|$)/.test(path) ? "staff" : "member");

export const loginPath = (area: Area, next?: string | null) =>
  (area === "staff" ? "/login/staff" : "/login") + (next ? `?next=${encodeURIComponent(next)}` : "");

/** The page to open after login, or null when it is not a page of this site and this area. */
export function safeNext(area: Area, wanted: unknown): string | null {
  if (typeof wanted !== "string" || !wanted.startsWith("/")) return null;
  let url: URL;
  try {
    url = new URL(wanted, "http://here");
  } catch {
    return null;
  }
  // "/.//evil.example" stays on this host but gives the path "//evil.example", which a browser reads as another site.
  if (url.host !== "here" || url.pathname.startsWith("//")) return null;
  if (areaOf(url.pathname) !== area || /^\/(login|logout|api)(\/|$)/.test(url.pathname)) return null;
  return url.pathname + url.search;
}
