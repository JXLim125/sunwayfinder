import "server-only";
import { cookies } from "next/headers";
import type { Area } from "./area";
import { cookieOptions, isCookieOf, OLD_STAFF_COOKIES, OLD_STAFF_PATH } from "./cookie-options";
import { createClient } from "./server";

/** Ends one session of this browser and leaves the other alone. Only in a Server Action: a page cannot set cookies. */
export async function endSession(area: Area) {
  try {
    await (await createClient(area)).auth.signOut({ scope: "local" });
  } catch (cause) {
    console.error("The login service did not end a session", cause);
  }
  // Whatever the login service answered, this browser forgets the session.
  const { path } = cookieOptions(area);
  const store = await cookies();
  for (const { name } of store.getAll()) if (isCookieOf(area, name)) store.delete({ name, path });
  if (area === "staff") await forgetOldStaff();
}

export async function forgetOldStaff() {
  const store = await cookies();
  for (const name of OLD_STAFF_COOKIES) store.delete({ name, path: OLD_STAFF_PATH });
}
