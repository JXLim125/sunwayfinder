import "server-only";
import { createChunks, createServerClient, DEFAULT_COOKIE_OPTIONS, isChunkLike, stringToBase64URL } from "@supabase/ssr";
import { createClient as createPlainClient, type JWK, type Session } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { areaOf, PATH_HEADER, type Area } from "./area";
import { cookieOptions, publicSession } from "./cookie-options";
import { sessionIdOf, stampFor, timeCookie } from "./last-use";

/** The address of the page, from src/proxy.ts. For a Server Action it is the page that called it. */
export const currentPath = async () => (await headers()).get(PATH_HEADER) ?? "/";

// Vercel writes this header itself. Anywhere else a visitor could invent it, and get new tries with each new address.
export async function networkAddress() {
  return process.env.VERCEL ? (await headers()).get("x-vercel-forwarded-for") : null;
}

/** The session that this page uses. A staff page never uses the student's one. The login check asks here too (auth.ts). */
export const sessionHere = async (area?: Area): Promise<Area> =>
  (area ?? areaOf(await currentPath())) === "staff" ? "staff" : publicSession((await cookies()).getAll());

// The own session of the visitor, so the access rules of the database apply. Make a new one for each request.
export async function createClient(session?: Area) {
  const of = session ?? (await sessionHere());
  const store = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: cookieOptions(of),
      cookies: {
        getAll: () => store.getAll(),
        setAll(list) {
          try {
            for (const { name, value, options } of list) store.set(name, value, options);
          } catch {
            // A page cannot set cookies. src/proxy.ts has already refreshed the session by then.
          }
        },
      },
    },
  );
}

/**
 * Puts a session that the login service has just given into the browser's cookies, as createClient(area) writes it after
 * auth.setSession(), but without setSession's extra request for the person. Only in a Server Action, and only after every check of the login. The 12 hours start here (last-use.ts).
 */
export async function saveSession(area: Area, session: Session) {
  const id = sessionIdOf(session.access_token);
  if (!id) throw new Error("The login token names no session");
  const { name, ...options } = cookieOptions(area);
  const kept = { ...DEFAULT_COOKIE_OPTIONS, ...options };
  const parts = createChunks(name!, `base64-${stringToBase64URL(JSON.stringify(session))}`);
  const store = await cookies();
  // The parts of an older session that the new one does not overwrite would be read together with it.
  for (const { name: old } of store.getAll()) {
    if (isChunkLike(old, name!) && !parts.some((part) => part.name === old)) store.set(old, "", { ...kept, maxAge: 0 });
  }
  for (const part of parts) store.set(part.name, part.value, kept);
  store.set(timeCookie(area), stampFor(id), kept);
}

/**
 * The public keys that sign the login tokens, from where getClaims() asks for them. Undefined when they cannot be had:
 * then getClaims() asks itself. The login asks for them ahead, beside other work.
 */
export const signingKeys = (): Promise<{ keys: JWK[] } | undefined> =>
  fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/.well-known/jwks.json`, {
    headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
  })
    .then(async (answer) => {
      const jwks = answer.ok ? await answer.json() : undefined;
      return Array.isArray(jwks?.keys) ? jwks : undefined;
    })
    .catch(() => undefined);

/** For the password check alone: it keeps the session to itself, so a refused person leaves nothing in the browser. */
export const passwordClient = () =>
  createPlainClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

/**
 * Supabase answers the first requests after a minute or so without requests slowly. The login page
 * calls this while the person types, so the log in finds the database and the login service awake. A public count and the
 * health address, with the publishable key: no person, no write, no try counted. Never fails.
 */
export async function wakeSupabase() {
  try {
    await Promise.all([
      passwordClient().rpc("count_public_items"),
      fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/health`, {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
      }).then((answer) => answer.arrayBuffer()),
    ]);
  } catch {
    // Only a wake-up: the page is sent already, and the log in works without it.
  }
}
