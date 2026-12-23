import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { combineChunks, stringFromBase64URL } from "@supabase/ssr";
import { IDLE_MS } from "@/app/logout/still-here";
import type { Area } from "./area";
import { cookieOptions } from "./cookie-options";

// Everybody is logged out 12 hours after the last use (spec, version 4.4, rule 8). The time stands in a cookie beside the
// session, with the clock of the server, and signed: the browser can neither change it nor put it beside another session.
// src/proxy.ts says what counts as use, writes the time and ends an old session; auth.ts refuses it once more by itself.
type Jar = { name: string; value: string }[];

export const timeCookie = (area: Area) => `${cookieOptions(area).name}-time`;

function sign(sessionId: string, at: string): Buffer {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("SUPABASE_SECRET_KEY is not set");
  return createHmac("sha256", secret).update(`sf-last-use:${sessionId}:${at}`).digest();
}

/** The value of the cookie for a session that is used now. */
export const stampFor = (sessionId: string, at = Date.now()) => `${at}.${sign(sessionId, String(at)).toString("base64url")}`;

/** How long this session still lasts, in ms. 0 or less: it is over, also without a time or with one that is not ours. */
export function leftOf(area: Area, jar: Jar, sessionId: unknown, now = Date.now()): number {
  const [, at, mark] = jar.find(({ name }) => name === timeCookie(area))?.value.match(/^(\d{1,15})\.([\w-]{43})$/) ?? [];
  if (!at || typeof sessionId !== "string" || !sessionId) return 0;
  return timingSafeEqual(Buffer.from(mark, "base64url"), sign(sessionId, at)) ? Number(at) + IDLE_MS - now : 0;
}

/** The number of the session in a login token. It stays when the token is renewed. The token is not checked here. */
export function sessionIdOf(token: string): string | null {
  try {
    const { session_id: id } = JSON.parse(stringFromBase64URL(token.split(".")[1]));
    return typeof id === "string" && id ? id : null;
  } catch {
    return null;
  }
}

/** The same for the session in the cookies. Null when there is none, or something that this site never wrote. */
export async function sessionIdIn(area: Area, jar: Jar): Promise<string | null> {
  const whole = await combineChunks(cookieOptions(area).name!, (part) => jar.find(({ name }) => name === part)?.value);
  if (!whole?.startsWith("base64-")) return null;
  try {
    return sessionIdOf(JSON.parse(stringFromBase64URL(whole.slice("base64-".length))).access_token);
  } catch {
    return null;
  }
}
