import { createHash } from "node:crypto";
import { parsePublicSearchParams } from "@/app/(public)/public-query";
import { getProfile } from "@/lib/auth";
import { showsNotice, type NoticeState } from "@/lib/notices";
import { createClient } from "@/lib/supabase/server";

const HEADERS = { "Cache-Control": "private, no-store" };
const ITEM_PATH = /^\/items\/(F-\d{1,9})$/i;
const REPORT_PATH = /^\/my-reports\/([FL]-\d{1,9})$/i;

type Row = Record<string, unknown>;

/** Rows of the database as the visitor may see them. A failed read is an error: as "nothing" it would look like a change. */
async function read(name: string, args?: Row): Promise<Row[]> {
  const { data, error } = await (await createClient()).rpc(name, args);
  if (error || !Array.isArray(data)) throw new Error(`Could not read ${name}`, { cause: error });
  return data;
}

async function readCount(args: Row): Promise<number> {
  const { data, error } = await (await createClient()).rpc("count_public_items", args);
  if (error || typeof data !== "number") throw new Error("Could not read count_public_items", { cause: error });
  return data;
}

async function readItem(ref: string): Promise<Row | null> {
  const { data, error } = await (await createClient()).rpc("public_item", { ref }).maybeSingle();
  if (error) throw new Error("Could not read public_item", { cause: error });
  return data as Row | null;
}

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("base64url").slice(0, 16);

/** The database gives rows of the same moment in any order, and the page sorts them itself. */
const anyOrder = (rows: Row[]) => rows.map((row) => JSON.stringify(row)).sort();

/** The page was drawn a moment before it was opened in the browser, on a slow connection some seconds. */
const DRAWN_MS = 5_000;

/** Whether something happened to these rows since the page was drawn. `age`: for how long it has been open, in ms. */
function newSince(age: string | null, rows: Row[]): boolean {
  if (!age || !/^\d{1,9}$/.test(age)) return false;
  const drawn = Date.now() - Number(age) - DRAWN_MS;
  return rows.some((row) => Object.entries(row).some(([key, value]) => key.endsWith("_at") && Date.parse(String(value)) > drawn));
}

/**
 * For src/components/live.tsx, which asks every 5 seconds, or every 30 when nobody touches the page: `stamp` is another
 * one when the page at `path` would show something else, and `unread` is the number at "My reports". Nothing in it says
 * what the page shows or who asks.
 */
export async function GET(request: Request): Promise<Response> {
  const asked = new URL(request.url).searchParams;
  const path = asked.get("path") ?? "";
  try {
    const reader = getProfile("member");
    const own = async (name: string) => ((await reader) ? read(name) : []);
    const news = own("my_notices");

    // What the page shows: public rows, and the own rows of this person.
    let shown: Promise<[unknown, Row[]]> | null = null;
    const report = path.match(REPORT_PATH)?.[1].toUpperCase();
    const item = path.match(ITEM_PATH)?.[1].toUpperCase();
    if (path === "/") {
      const { q, category, page } = parsePublicSearchParams(Object.fromEntries(asked));
      const which = { search: q || null, category };
      shown = Promise.all([read("list_public_items", { ...which, page, photos_all: true }), readCount(which)]).then((list) => [list, []]);
    } else if (item) {
      // A visitor has no request, and staff cannot make one.
      const requests = reader.then((person) => (person?.role === "member" ? read("my_requests") : []));
      shown = Promise.all([readItem(item), requests]).then(([row, all]) => [row, all.filter(({ ref_no }) => ref_no === item)]);
    } else if (path === "/my-reports" || report) {
      shown = Promise.all([own("my_reports"), own("my_requests"), news]).then(([reports, requests, notices]) => [
        null,
        [
          ...(report ? reports.filter(({ ref_no }) => ref_no === report) : reports),
          ...requests,
          // Reading the news is no change: the page does it itself.
          ...notices.map((notice) => ({ ...notice, read_at: undefined })),
        ],
      ]);
    }

    const [person, notices, page] = await Promise.all([reader, news, shown]);
    const signedIn = Boolean(person);
    const unread = notices.filter((row) => row.read_at === null && showsNotice(row as unknown as NoticeState)).length;
    if (!page || (!person && !item && path !== "/")) return Response.json({ stamp: null, unread, signedIn }, { headers: HEADERS });
    const [open, mine] = page;
    // The first answer is what the next ones are compared with. When the page may be older than these rows, it gets a
    // stamp of its own, so the next answer is a change. shortcut: public rows carry no time, so on Home and an item page
    // a change in the second between drawing and first answer waits for the next one, needs a time in those functions.
    const stamp = hash([open, anyOrder(mine), ...(newSince(asked.get("age"), mine) ? ["older"] : [])]);
    return Response.json({ stamp, unread, signedIn }, { headers: HEADERS });
  } catch (error) {
    console.error("Could not answer what is new", error);
    return Response.json({ stamp: null, unread: 0 }, { status: 503, headers: HEADERS });
  }
}
