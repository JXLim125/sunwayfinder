import "server-only";
import type { JWK, SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { siteKind } from "@/lib/site";
import { areaOf, loginPath, safeNext, type Area } from "@/lib/supabase/area";
import { leftOf } from "@/lib/supabase/last-use";
import { createClient, currentPath, sessionHere } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export interface Profile {
  id: string;
  loginId: string;
  fullName: string;
  role: Role;
}

/**
 * jwks: the keys that sign the login tokens, when they were asked for already (signingKeys() in server.ts).
 * lasts: whether the session with this number may still be used. The log in has just made it.
 */
export async function readProfile(
  supabase: SupabaseClient,
  jwks?: { keys: JWK[] },
  lasts: (sessionId: unknown) => boolean = () => true,
): Promise<Profile | null> {
  const { data: auth } = await supabase.auth.getClaims(undefined, jwks && { jwks });
  if (!auth || !lasts(auth.claims.session_id)) return null;
  // The role comes from the table only. What the token says about roles is not used.
  const { data, error } = await supabase
    .from("profiles")
    .select("id, login_id, full_name, role")
    .eq("id", auth.claims.sub)
    .maybeSingle();
  if (error) throw new Error("Could not read the profile", { cause: error });
  return data && { id: data.id, loginId: data.login_id, fullName: data.full_name, role: data.role };
}

/** Which of the two sessions a person with this role has. */
export const sessionFor = (role: Role): Area => (role === "member" ? "member" : "staff");

// Read once per request, also when the header and the page both ask. A session that holds the other kind of person is nobody.
const profileOf = cache(async (session: Area) => {
  const jar = (await cookies()).getAll();
  // src/proxy.ts has ended a session of 12 hours ago already. This is the check that does not trust it.
  const profile = await readProfile(await createClient(session), undefined, (id) => leftOf(session, jar, id) > 0);
  return profile && sessionFor(profile.role) === session ? profile : null;
});

/**
 * The person who uses this area. Without an area: the one of the page's address. The "member" area is all public and
 * student pages: there it is the student, or a staff member when no student is logged in in this browser.
 */
export const getProfile = async (area?: Area) => profileOf(await sessionHere(area));

async function toLogin(area: Area): Promise<never> {
  redirect(loginPath(area, safeNext(area, await currentPath())));
}

// Call one of these first in every page, action and route handler: a layout does not protect its pages.
// For a real 307 or 404 status, a staff page has no loading.tsx or <Suspense> above the call.
// They choose the session as createClient() does, so the check and the work use the same one.
/** Anybody with a login: staff can report and search too. */
export async function requireMember(): Promise<Profile> {
  return (await getProfile()) ?? toLogin("member");
}

/**
 * Only on the staff site, and there only on a staff address: a staff action that is called from a public page is refused,
 * also with a staff session. On the public site it is "Page not found", because the staff login would name the staff site.
 */
export async function requireStaff(): Promise<Profile> {
  if ((await siteKind()) !== "staff") notFound();
  const profile = areaOf(await currentPath()) === "staff" ? await getProfile("staff") : null;
  return profile ?? toLogin("staff");
}

export async function requireAdmin(): Promise<Profile> {
  const profile = await requireStaff();
  if (profile.role !== "admin") notFound();
  return profile;
}
