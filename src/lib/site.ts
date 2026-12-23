import "server-only";
import { headers } from "next/headers";

// One build serves two sites (spec, version 4, rule 8). The host of the request decides which one: a host in STAFF_HOSTS
// is the staff site, every other host the public one. src/proxy.ts keeps each site to its own pages; requireStaff() and
// the staff login ask again, because a server action can be sent to any address.
export type SiteKind = "public" | "staff";

// Without the setting, `next dev` only has a staff host: a second address of the same dev server, localhost:3001 (or a
// Host header with it). A build replaces NODE_ENV with "production", so this never exists on a hosted site.
const staffHosts = () =>
  (process.env.STAFF_HOSTS ?? (process.env.NODE_ENV === "development" ? "localhost:3001" : ""))
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

/** Exact match with the port. Without STAFF_HOSTS every host is public, so no staff page can be reached. */
export const kindOf = (host: string | null): SiteKind =>
  host && staffHosts().includes(host.toLowerCase()) ? "staff" : "public";

export const siteKind = async (): Promise<SiteKind> => kindOf((await headers()).get("host"));

/** The address of the other site for a link, or null. Only from the server: the browser files must not hold it. */
export function siteUrl(name: "PUBLIC_SITE_URL" | "STAFF_SITE_URL"): string | null {
  try {
    const url = new URL(process.env[name] ?? "");
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}
