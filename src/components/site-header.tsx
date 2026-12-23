import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { getProfile } from "@/lib/auth";
import { siteKind, siteUrl } from "@/lib/site";
import { isCookieOf, publicSession } from "@/lib/supabase/cookie-options";
import { HeaderBar } from "./header-bar";
import { Logo } from "./logo";

/** The header of the public and student pages. On the staff site only the logo (src/proxy.ts sends "/" there to /staff), behind the staff menu. */
export async function SiteHeader() {
  // That site has no public pages to link to and no student session to show. The staff pages hide it (.behind).
  if ((await siteKind()) === "staff")
    return (
      <header className="top public behind">
        <div className="wrap">
          <Logo href="/" />
        </div>
      </header>
    );
  const jar = (await cookies()).getAll();
  const session = publicSession(jar);
  const known = jar.some(({ name }) => isCookieOf(session, name));
  // From the server only, and to Named only, which shows it to staff after the database said who it is.
  const staffSite = siteUrl("STAFF_SITE_URL");
  // The name needs the database. A ready header goes in the first part of the page: as a <Suspense> React would send it
  // after a page that came whole (arrive.tsx), and show it up to 300 ms late. When the database is slow, the right menu is
  // there until it answers, so that nothing jumps.
  const person = readPerson();
  if ((await waitUpTo(person, WAIT_MS)) !== LATE) return <Named person={person} staffSite={staffSite} />;
  return (
    <Suspense fallback={<HeaderBar name={known ? "" : null} desk={session === "staff" || undefined} />}>
      <Named person={person} staffSite={staffSite} />
    </Suspense>
  );
}

// As long as arrive.tsx waits for a page, so the header is ready when the page is.
const WAIT_MS = 250;
const LATE = Symbol("late");

function waitUpTo<T>(promise: Promise<T>, ms: number): Promise<T | typeof LATE> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([promise, new Promise<typeof LATE>((done) => (timer = setTimeout(() => done(LATE), ms)))]).finally(() => clearTimeout(timer));
}

async function readPerson() {
  try {
    return await getProfile("member");
  } catch (cause) {
    unstable_rethrow(cause); // what Next.js itself throws is not an error of ours
    return null;
  }
}

async function Named({ person: reading, staffSite }: { person: ReturnType<typeof readPerson>; staffSite: string | null }) {
  const person = await reading;
  const staff = !!person && person.role !== "member";
  return (
    <HeaderBar
      name={person?.fullName ?? null}
      desk={staff || undefined}
      deskLink={staff && staffSite ? { href: staffSite, label: "Staff site" } : undefined}
    />
  );
}
