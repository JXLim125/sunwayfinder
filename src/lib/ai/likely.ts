import "server-only";
import { failed, type Failure } from "@/lib/ai/plain";
import { toMatch, type ShortlistItem } from "@/lib/ai/to-match";
import { basicColourOf } from "@/lib/colours";
import { itemTitle } from "@/lib/item-title";
import { adminClient } from "@/lib/supabase/admin";
import { CATEGORIES, DETAILS_PRIVATE, type Category, type PossibleMatch, type Tags } from "@/lib/types";

// Likely pairs of lost reports and items, by words only: no Claude call, no daily limit. They read with the secret
// key. likelyItemsForOwner checks the owner itself; for the other two the caller checks for staff first.

export type LikelyItemsResult = { ok: true; matches: PossibleMatch[] } | Failure;

export interface LikelyReport {
  reportId: string;
  refNo: string;
  category: Category;
  title: string;
  lostPlace: string;
  lostOn: string;
}
export type LikelyReportsResult = { ok: true; reports: LikelyReport[] } | Failure;

interface Described {
  category: string;
  item_name: string | null;
  colours: string[] | null;
  brand: string | null;
  description: string | null;
}

/** Report fields needed for matching, when the caller already has the row (skips re-reading lost_reports). */
export interface LikelyReportInput extends Described {
  lost_on: string;
}

/** Item fields needed for matching, when the caller already has the row (skips re-reading items). */
export interface LikelyItemInput extends Described {
  found_on: string;
  tags?: Tags | null;
}

interface ItemRow extends ShortlistItem, Described {
  category: Category;
  colours: string[];
  item_name: string | null;
  brand: string | null;
  is_cash: boolean;
  tags: Tags | null;
}
interface ReportRow extends Described {
  id: string;
  ref_no: string;
  reporter_id: string;
  category: Category;
  colours: string[];
  lost_place: string;
  lost_on: string;
}

const SHOWN = 3;
const FOR_OWNER = 10; // the page shows 3 of them, without those that the owner said No to
const LIKELY = 7; // the category and one colour, or as much in words
// shortcut: only the newest 500 rows are compared; do this in the database when more are stored at one time.
const MOST_ROWS = 500;
const ITEM = "id, ref_no, category, item_name, sensitive, is_cash, colours, brand, description, tags, found_place, found_on, photo_status";
const REPORT = "id, ref_no, reporter_id, category, item_name, colours, brand, description, lost_place, lost_on";

// Words that say nothing about which thing it is.
const EMPTY_WORDS = new Set<string>([..."and the with for has was one its from item small large".split(" "), ...CATEGORIES]);
// As items.is_cash in the database.
const MONEY = /\b(?:cash|money|duit|wang|tunai|ringgit|bank ?notes?|rm ?\d+)\b/i;
const NEARLY: Record<string, string> = { navy: "blue", silver: "grey" };

function wordsOf(...texts: (string | null | undefined)[]): Set<string> {
  const words = texts.join(" ").toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
  return new Set(words.filter((word) => !EMPTY_WORDS.has(word)));
}
const shared = <T>(a: Set<T>, b: Set<T>) => [...a].filter((x) => b.has(x)).length;

/** `forOwner` leaves out what only security may know, because the order of the results would tell it. */
function factsOf(row: Described & { tags?: Tags | null }, forOwner = false) {
  const { tags } = row;
  const isMoney = MONEY.test(row.item_name ?? "");
  const name = isMoney ? wordsOf("cash", forOwner ? null : row.item_name) : wordsOf(row.item_name);
  const isPrivate = forOwner && (isMoney || DETAILS_PRIVATE.includes(row.category as Category));
  const words = isPrivate ? [] : [row.brand, row.description, tags?.brand_or_text, ...(tags?.features ?? [])];
  return {
    categories: new Set([row.category, tags?.category].filter((category) => category && category !== "other")),
    name,
    words: new Set([...name, ...wordsOf(...words)]),
    colours: new Set(
      [...(row.colours ?? []), ...(tags?.colours ?? [])].map((colour) => {
        const basic = basicColourOf(colour) ?? colour;
        return NEARLY[basic] ?? basic;
      })
    ),
  };
}

/** The scoring of shortlist_items in the database, or 0 when it is too little to be likely. */
function score(a: ReturnType<typeof factsOf>, b: ReturnType<typeof factsOf>): number {
  // Two things without a category are alike only when one has the name of the other.
  const sameKind = shared(a.categories, b.categories) > 0 || shared(a.name, b.words) > 0 || shared(b.name, a.words) > 0;
  const points = (sameKind ? 5 : 0) + 2 * shared(a.colours, b.colours) + Math.min(6, shared(a.words, b.words));
  const colourUnknown = a.colours.size === 0 || b.colours.size === 0;
  return points >= LIKELY || (sameKind && colourUnknown) ? points : 0;
}

function best<T>(rows: T[], points: (row: T) => number, day: (row: T) => string, near: string, most = SHOWN): T[] {
  const daysOff = (row: T) => Math.abs(Date.parse(day(row)) - Date.parse(near));
  return rows
    .map((row) => ({ row, points: points(row), off: daysOff(row) }))
    .filter((r) => r.points > 0)
    .sort((a, b) => b.points - a.points || a.off - b.off)
    .slice(0, most)
    .map((r) => r.row);
}

async function findItems(reportId: string, ownerId?: string, known?: LikelyReportInput): Promise<LikelyItemsResult> {
  try {
    const db = adminClient();
    let report: LikelyReportInput | null = known ?? null;
    if (!report) {
      const found = await db.from("lost_reports").select(REPORT).eq("id", reportId).is("deleted_at", null).maybeSingle();
      if (found.error) throw found.error;
      const row = found.data as ReportRow | null;
      if (!row || (ownerId && row.reporter_id !== ownerId)) return { ok: true, matches: [] };
      report = row;
    }

    const stored = await db
      .from("items")
      .select(ITEM)
      .eq("status", "stored")
      .is("deleted_at", null)
      .gte("found_on", report.lost_on) // as found_from of shortlist_items: found before the loss, it is another thing
      .order("received_at", { ascending: false })
      .limit(MOST_ROWS);
    if (stored.error) throw stored.error;
    const wanted = factsOf(report);
    const rows = best(
      stored.data as unknown as ItemRow[],
      (item) => score(wanted, factsOf(item, !!ownerId)),
      (item) => item.found_on,
      report.lost_on,
      ownerId ? FOR_OWNER : SHOWN
    );
    // The public list shows no brand either while the photo waits for its check.
    const shown = rows.map((item) => ({
      ...item,
      brand: item.photo_status === "pending" ? null : item.brand,
      ...(item.is_cash && { item_name: "Cash", brand: null, sensitive: true }),
    }));
    return { ok: true, matches: shown.map((item) => toMatch(item)) };
  } catch (error) {
    return failed("likely items", error);
  }
}

/**
 * For the student after a lost report: up to 10 stored items that may be it, of which the page shows 3.
 * Pass `known` only when the caller already verified and loaded the owner's report, to skip re-reading lost_reports.
 * Never say that it is found.
 */
export const likelyItemsForOwner = (userId: string, reportId: string, known?: LikelyReportInput) =>
  findItems(reportId, userId, known);

/**
 * For staff, who may compare brand and description too.
 * Pass `known` when the caller already has the report row, to skip re-reading lost_reports.
 */
export const likelyItems = (reportId: string, known?: LikelyReportInput) => findItems(reportId, undefined, known);

/**
 * For staff: up to 3 open lost reports that this item may belong to.
 * Pass `known` when the caller already has the item row, to skip re-reading items.
 */
export async function likelyReports(itemId: string, known?: LikelyItemInput): Promise<LikelyReportsResult> {
  try {
    const db = adminClient();
    let item: LikelyItemInput | null = known ?? null;
    if (!item) {
      const found = await db.from("items").select(ITEM).eq("id", itemId).is("deleted_at", null).maybeSingle();
      if (found.error) throw found.error;
      item = found.data as unknown as ItemRow | null;
      if (!item) return { ok: true, reports: [] };
    }

    const open = await db
      .from("lost_reports")
      .select(REPORT)
      .eq("status", "open")
      .is("deleted_at", null)
      .lte("lost_on", item.found_on)
      .order("created_at", { ascending: false })
      .limit(MOST_ROWS);
    if (open.error) throw open.error;
    const facts = factsOf(item);
    const rows = best(
      open.data as unknown as ReportRow[],
      (report) => score(facts, factsOf(report)),
      (report) => report.lost_on,
      item.found_on
    );
    return {
      ok: true,
      reports: rows.map((r) => ({
        reportId: r.id,
        refNo: r.ref_no,
        category: r.category,
        title: itemTitle({ category: r.category, itemName: r.item_name, colours: r.colours }),
        lostPlace: r.lost_place,
        lostOn: r.lost_on,
      })),
    };
  } catch (error) {
    return failed("likely reports", error);
  }
}
