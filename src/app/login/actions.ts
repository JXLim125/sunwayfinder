"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { readProfile, sessionFor } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { areaOf, safeNext } from "@/lib/supabase/area";
import { endSession, forgetOldStaff } from "@/lib/supabase/end-session";
import { timeCookie } from "@/lib/supabase/last-use";
import { currentPath, passwordClient, saveSession, signingKeys } from "@/lib/supabase/server";
import { homePath } from "./home-path";
import { loginEmail, parseLoginId } from "./login-id";

export interface LoginState {
  error: string | null;
  loginId: string;
}

const WRONG = "Wrong ID or password.";
const DOWN = "Login does not work right now. Please try again later.";
// Only someone who typed the right password reads this, and it names no address: the staff site stays unnamed.
const STAFF_LOGIN = "This is the staff login. Students log in on the public site.";

// The login service answers faster for an unknown ID. Every refusal waits until this long after the start, and a slower
// one until the next multiple, so the time says as little as the words.
const REFUSAL_MS = 1500;

// The limits of login_check() in 0006_version2.sql: for one network address, and for all of them together ("*").
const TRIES = 5;
const TRIES_FROM_ALL = 50;
const BREAK_MINUTES = 15;

// Vercel writes this header itself. Anywhere else a visitor could invent it, and get new tries with each new address.
async function networkAddress() {
  return process.env.VERCEL ? (await headers()).get("x-vercel-forwarded-for") : null;
}

// Wrong passwords count for the ID together with the network address, so nobody can lock out an ID from elsewhere.
async function countLogin(name: "login_check" | "login_result", args: { login_id: string; ok?: boolean }) {
  const admin = adminClient();
  const address = await networkAddress();
  if (address) {
    const answer = await admin.rpc(name, { ...args, address });
    // PGRST202: this database does not have the argument yet (0006). Nothing was counted, so ask in the old way.
    if (answer.error?.code !== "PGRST202") return answer;
  }
  return admin.rpc(name, args);
}

/**
 * What a refused person reads. The count is the same for an ID that does not exist, because login_check() counts every ID.
 * shortcut: the database keeps an IPv6 address in a shorter form, which is not found here, so such a person reads no count.
 * Look for it with private.network() when the site gets visitors over IPv6.
 */
async function refusal(loginId: string, locked: boolean): Promise<string> {
  const own = (await networkAddress()) ?? "";
  const { data } = await adminClient().from("login_attempts").select("address, failed_count, locked_until").eq("login_id", loginId);
  const counts = (data ?? []).filter(({ address }) => address === own || (own !== "" && address === "*"));

  const wait = Math.max(...counts.map(({ locked_until }) => (locked_until ? Date.parse(locked_until) - Date.now() : 0)), 0);
  if (locked || wait > 0) {
    const minutes = Math.ceil(wait / 60_000) || BREAK_MINUTES;
    return `Too many tries. Try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`;
  }
  const left = Math.min(...counts.map(({ address, failed_count }) => (address === "*" ? TRIES_FROM_ALL : TRIES) - failed_count));
  if (left !== 1 && left !== 2) return WRONG;
  return `${WRONG} ${left} ${left === 1 ? "try" : "tries"} left, then a ${BREAK_MINUTES} minute break.`;
}

/** Both login pages. The page decides who may come in: /login everybody, the staff login only staff. */
export async function login(_: LoginState, form: FormData): Promise<LoginState> {
  const start = Date.now();
  const page = areaOf(await currentPath());
  const typed = form.get("loginId");
  const loginId = parseLoginId(typed);
  const refuse = async (error: string): Promise<LoginState> => {
    await new Promise((done) => setTimeout(done, REFUSAL_MS - ((Date.now() - start) % REFUSAL_MS)));
    return { error, loginId: loginId ?? (typeof typed === "string" ? typed.slice(0, 20) : "") };
  };

  const password = form.get("password");
  // 72 is the most that the login service accepts.
  if (!loginId || typeof password !== "string" || !password || password.length > 72) return refuse(WRONG);

  // Needed only to check the token after the password check, but asked for now, beside the count: one wait less.
  const keys = signingKeys();
  // This counts the try, so it runs once, right before the password check.
  const { data: mayTry, error: checkError } = await countLogin("login_check", { login_id: loginId });
  if (checkError) return refuse(DOWN);
  if (!mayTry) return refuse(await refusal(loginId, true));

  const checked = passwordClient();
  const { data, error } = await checked.auth.signInWithPassword({ email: loginEmail(loginId), password });
  if (error) {
    const serviceTrouble = !error.status || error.status === 429 || error.status >= 500;
    return refuse(serviceTrouble ? DOWN : await refusal(loginId, false));
  }

  // A right password clears the count of this ID and address (login_result() in 0006_version2.sql). The answer does
  // not wait for it; wrong tries were counted by login_check() above, before any answer.
  const clearCount = () => after(() => countLogin("login_result", { login_id: loginId, ok: true }));

  const profile = await readProfile(checked, await keys);
  const area = profile && sessionFor(profile.role);
  if (!area) {
    // Someone without a profile. The try stays counted, so nothing tells that the password was right.
    await checked.auth.signOut({ scope: "local" });
    return refuse(await refusal(loginId, false));
  }
  if (page === "staff" && area !== "staff") {
    // A student on the staff login with the right password: no session, and the try is not held against them.
    await checked.auth.signOut({ scope: "local" });
    clearCount();
    return refuse(STAFF_LOGIN);
  }

  // The session comes straight from the login service and was checked above, so it is not sent there again.
  await saveSession(area, data.session);
  if (area === "staff") await forgetOldStaff();
  // If this fails, the old count stays: the person is logged in, and only later tries are fewer.
  clearCount();

  // The person who logged in on the public side has it now.
  if (page === "member" && area === "staff") {
    await endSession("member");
    (await cookies()).delete({ name: timeCookie("member"), path: "/" });
  }
  redirect(safeNext(page, form.get("next")) ?? (page === area ? homePath(page) : "/"));
}
