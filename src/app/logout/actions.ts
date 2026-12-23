"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { areaOf, type Area } from "@/lib/supabase/area";
import { endSession } from "@/lib/supabase/end-session";
import { timeCookie } from "@/lib/supabase/last-use";
import { currentPath } from "@/lib/supabase/server";

/**
 * In the staff area it ends the staff session. On a public page the session of the person that the page showed: `desk` is
 * true when that was a staff member. The browser sends it, because an old tab can show a student who is gone already, and
 * its button must not end the other session. It can only choose between the two sessions of this same browser.
 */
export async function logOut(desk: boolean) {
  const inStaffArea = areaOf(await currentPath()) === "staff";
  const area: Area = inStaffArea || desk === true ? "staff" : "member";
  await endSession(area);
  const store = await cookies();
  if (store.getAll().some(({ name }) => name === timeCookie(area))) store.delete({ name: timeCookie(area), path: "/" });
  redirect(inStaffArea ? "/login/staff" : "/");
}
