import { createServerClient, DEFAULT_COOKIE_OPTIONS } from "@supabase/ssr";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { IDLE_MS, OWN_LOAD, USE_HEADER, type Answer } from "@/app/logout/still-here";
import { kindOf, siteUrl } from "@/lib/site";
import { areaOf, loginPath, PATH_HEADER, safeNext, type Area } from "@/lib/supabase/area";
import { cookieOptions, isCookieOf, isOldCookie, publicSession } from "@/lib/supabase/cookie-options";
import { leftOf, sessionIdIn, stampFor, timeCookie } from "@/lib/supabase/last-use";

/** No page has this address, so it shows "Page not found", the same as any address that does not exist. */
export const NOT_FOUND_PATH = "/page-not-found";
// What the staff site serves besides the staff pages. The others of its files do not run the proxy (config below).
const STAFF_SITE_FILES = /^\/(?:robots\.txt|manifest\.webmanifest|_next\/)/;

// Keeps each of the two sites to its own pages (src/lib/site.ts), refreshes the sessions, because pages cannot set
// cookies, ends them 12 hours after the last use, and tells the page its own address. It is not the access check: that is
// in src/lib/auth.ts.
export async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (!hasDatabaseSettings()) return noDatabaseSettings();
  const { pathname, search } = request.nextUrl;
  const staffSite = kindOf(request.headers.get("host")) === "staff";
  const staffPage = areaOf(pathname) === "staff";
  if (!staffSite && staffPage) return notFound(request);
  if (staffSite && !staffPage && !STAFF_SITE_FILES.test(pathname)) {
    if (pathname === "/") return NextResponse.redirect(new URL("/staff", request.url));
    const publicSite = siteUrl("PUBLIC_SITE_URL");
    const page = isRead(request) && !pathname.startsWith("/api/");
    return publicSite && page ? NextResponse.redirect(new URL(pathname + search, publicSite)) : notFound(request);
  }
  request.headers.set(PATH_HEADER, pathname + search);

  const fresh = new Headers();
  const changed: Parameters<NextResponse["cookies"]["set"]>[] = [];
  const refresh = (area: Area) =>
    createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      cookieOptions: cookieOptions(area),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, headers) {
          for (const { name, value, options } of list) {
            request.cookies.set(name, value); // for the page in this same request
            changed.push([name, value, options]);
          }
          for (const [name, value] of Object.entries(headers)) fresh.set(name, value);
        },
      },
    }).auth.getClaims();

  const report = request.headers.get(USE_HEADER);
  const used = isUse(request);
  let ended = false;
  /** Gives how long the session lasts, as in Answer. An old one is taken out of this request and out of the browser. */
  async function visit(area: Area): Promise<Answer["left"]> {
    const jar = request.cookies.getAll();
    if (!jar.some(({ name, value }) => value !== "" && isCookieOf(area, name))) return null;
    const id = await sessionIdIn(area, jar);
    const left = leftOf(area, jar, id);
    if (id && left > 0) {
      if (used) {
        const stamp = stampFor(id);
        request.cookies.set(timeCookie(area), stamp); // for the check in this same request
        // With the name last: the options carry that of the session, and Next.js would write the time over it.
        changed.push([timeCookie(area), stamp, { ...DEFAULT_COOKIE_OPTIONS, ...cookieOptions(area), name: timeCookie(area) }]);
      }
      if (!report) await refresh(area);
      return used ? IDLE_MS : left;
    }
    for (const { name } of jar) {
      if (!isCookieOf(area, name) && name !== timeCookie(area)) continue;
      request.cookies.delete(name);
      changed.push([name, "", { path: "/", maxAge: 0 }]);
    }
    if (!id) return null; // not a session
    ended = true;
    event.waitUntil(endAtSupabase(area, jar));
    return 0;
  }

  let response: NextResponse;
  if (report) {
    const left = await visit(staffSite || report.endsWith(" desk") ? "staff" : "member");
    const answer: Answer = { left, login: loginPath(areaOf(pathname)) };
    response = NextResponse.json(answer, { headers: { "Cache-Control": "no-store" } });
  } else {
    // The staff site uses only the staff session. The public pages that of the student, or the staff member's without one.
    if (staffSite) await visit("staff");
    else {
      await visit("member");
      if (publicSession(request.cookies.getAll()) === "staff") await visit("staff");
    }
    // Every page is Log in then, with the way back. An action, the log in and /api answer by themselves, as for a visitor.
    const next = ended && isRead(request) ? safeNext(areaOf(pathname), pathname + search) : null;
    response = next
      ? NextResponse.redirect(new URL(loginPath(areaOf(pathname), next), request.url))
      : NextResponse.next({ request, headers: fresh });
  }
  if (request.cookies.has(OWN_LOAD) && isDocument(request)) changed.push([OWN_LOAD, "", { path: "/", maxAge: 0 }]);
  for (const cookie of changed) response.cookies.set(...cookie);
  for (const { name } of request.cookies.getAll()) {
    if (isOldCookie(name)) response.cookies.set(name, "", { path: "/", maxAge: 0 });
  }
  return response;
}

const isRead = ({ method }: NextRequest) => method === "GET" || method === "HEAD";

/** A whole page, and not something that a script or a page loads. Old browsers do not send the first header. */
const isDocument = ({ headers }: NextRequest) =>
  (headers.get("sec-fetch-dest") ?? (headers.get("accept")?.includes("text/html") ? "document" : "")) === "document";

/**
 * Whether a person did this: a press that the browser reports (still-here.ts), a page that opens, or a form without
 * scripts. Not a page that loads itself after a live refresh (OWN_LOAD).
 * An action counts by the press that sends it. Its own answer may set no cookie here: Next.js takes a cookie of the proxy
 * for one that the action changed, and loads the whole page anew ("Page not found" right after an item was deleted).
 * What a script loads never counts by itself: Next.js hides from this file whether it is a press on a link, a page loaded
 * ahead or the refresh of live.tsx. The report comes with every press, so nobody who is active is missed.
 */
function isUse(request: NextRequest): boolean {
  const report = request.headers.get(USE_HEADER);
  if (report) return report.startsWith("press");
  if (request.headers.has("next-action")) return false;
  return (!isRead(request) || isDocument(request)) && request.cookies.get(OWN_LOAD)?.value !== request.nextUrl.pathname;
}

/** This session only. The browser has forgotten it and auth.ts refuses it, also when the login service does not answer. */
async function endAtSupabase(area: Area, jar: { name: string; value: string }[]) {
  try {
    const { error } = await createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
      cookieOptions: cookieOptions(area),
      cookies: { getAll: () => jar, setAll: () => {} },
    }).auth.signOut({ scope: "local" });
    if (error && (error.status ?? 500) >= 500) throw error;
  } catch (cause) {
    console.error("The login service did not end an old session", cause);
  }
}

/** No session work and no redirect, so nothing in the answer says what is at this address. */
function notFound(request: NextRequest) {
  request.headers.set(PATH_HEADER, NOT_FOUND_PATH);
  return NextResponse.rewrite(new URL(NOT_FOUND_PATH, request.url), { request });
}

const hasDatabaseSettings = () =>
  Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() &&
      process.env.SUPABASE_SECRET_KEY?.trim(),
  );

const NO_DATABASE_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>No database settings | SunwayFinder</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 2rem 1.25rem; color: #1f2937; background: #f9fafb; line-height: 1.6; }
    main { max-width: 36rem; margin: 3rem auto; padding: 1.75rem; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; }
    h1 { margin: 0 0 0.75rem; font-size: 1.375rem; line-height: 1.3; }
    p { margin: 0.75rem 0 0; }
    code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.92em; background: #f3f4f6; padding: 0.15em 0.4em; border-radius: 4px; }
  </style>
</head>
<body>
  <main>
    <h1>This copy has no database settings</h1>
    <p>To try the website with empty lists and no database, stop this server and run <code>npm run demo</code>.</p>
    <p>To connect a Supabase database, follow the setup steps in <code>README.md</code>.</p>
  </main>
</body>
</html>`;

function noDatabaseSettings() {
  return new NextResponse(NO_DATABASE_HTML, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export const config = {
  matcher: [
    // Not the files of this site: public/ and the icons beside the pages. A page whose address ends like a picture runs it.
    // Every browser can read this list as a file, so it does not name the staff area.
    "/((?!_next/static|_next/image|api/photo/|(?:art|brand)/|[^/]*\\.(?:svg|png|ico)$).*)",
    // Nobody gets past the proxy with this header. The value must be written out: it is PATH_HEADER.
    { source: "/:path*", has: [{ type: "header", key: "x-sf-path" }] },
  ],
};
