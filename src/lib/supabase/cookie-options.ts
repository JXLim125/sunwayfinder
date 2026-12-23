import type { CookieOptionsWithName } from "@supabase/ssr";
import type { Area } from "./area";

const NAME: Record<Area, string> = { member: "sf-member", staff: "sf-desk" };

export const cookieOptions = (area: Area): CookieOptionsWithName => ({
  name: NAME[area],
  // Both go to the whole site, because staff use the public pages too. Which page uses which is in server.ts.
  path: "/",
  // Another site can open a page of this one with the session, but cannot send a form or an action with it.
  sameSite: "lax",
  // The library's default lets browser scripts read the session. Here only the server needs it.
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
});

/** A long session is split over "sf-member.0", "sf-member.1" and so on. */
const isPart = (name: string, whole: string) => name === whole || name.startsWith(`${whole}.`);
export const isCookieOf = (area: Area, name: string) => isPart(name, NAME[area]);

/** Public and student pages belong to the student. Without one, to the staff member. An ended session has no value. */
export function publicSession(jar: { name: string; value: string }[]): Area {
  const has = (area: Area) => jar.some(({ name, value }) => value !== "" && isCookieOf(area, name));
  return !has("member") && has("staff") ? "staff" : "member";
}

/**
 * Version 2 sent the staff session to the staff pages only. It had another name, because a browser keeps two cookies with
 * one name and two paths, and sends the old one first. The other pages cannot see it, so a log in and a log out remove
 * every name it could have. Since version 4 it is never read: its path is a staff address, which the public site does
 * not have, and the staff site is a new host that never got it.
 */
export const OLD_STAFF_PATH = "/staff";
export const OLD_STAFF_COOKIES = ["sf-staff", ...[0, 1, 2, 3, 4].map((part) => `sf-staff.${part}`)];

/** Version 1 had one cookie for everybody, with the library's own name. */
export const isOldCookie = (name: string) =>
  isPart(name, `sb-${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0]}-auth-token`);
