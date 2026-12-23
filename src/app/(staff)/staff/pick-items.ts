import "server-only";
import { formatDate } from "@/lib/format";
import { relatedCategories } from "@/lib/related-categories";
import { createClient } from "@/lib/supabase/server";
import { photoStateOf } from "./items/[id]/item-rules";
import type { PickItem } from "./item-picker";
import { titleOf } from "./job";
import { searchTextOf } from "./pick-logic";
import { withPhotos } from "./photo-urls";
import { readAll } from "./queries";

type One<T> = T | T[] | null | undefined;
const one = <T>(value: One<T>): T | null => (Array.isArray(value) ? (value[0] ?? null) : (value ?? null));

export interface PickSourceRow {
  id: string;
  ref_no: string;
  category: string;
  item_name: string | null;
  colours: string[] | null;
  brand: string | null;
  description?: string | null;
  found_place: string;
  found_on: string;
  status: "reported" | "stored" | "claimed";
  photo_status: string;
  redacted_path: string | null;
  slot_id: number | null;
  box_id: number | null;
  reporter?: One<{ login_id: string }>;
  slot?: One<{ label: string }>;
  box?: One<{ label: string }>;
}

const COLUMNS =
  "id, ref_no, reporter_id, category, item_name, colours, brand, description, found_place, found_on, status, photo_status, redacted_path, slot_id, box_id, reporter:profiles!reporter_id(login_id), slot:locations!slot_id(label), box:locations!box_id(label)";

/**
 * Order items for "Which item is it?" without dropping any: (1) ids in `first` in their order,
 * (2) items with `preferCategory`, (3) items in categories related to `preferCategory`, (4) the rest.
 * Within each group the original order is kept.
 */
export function orderPickItems<T extends { id: string; category: string }>(
  items: readonly T[],
  first: readonly string[] = [],
  preferCategory?: string | null
): T[] {
  const firstRank = new Map<string, number>();
  for (let i = 0; i < first.length; i++) {
    if (!firstRank.has(first[i])) firstRank.set(first[i], i);
  }
  const related = preferCategory ? new Set<string>(relatedCategories(preferCategory)) : null;
  const group = (item: T) => {
    if (firstRank.has(item.id)) return 0;
    if (preferCategory && item.category === preferCategory) return 1;
    if (related?.has(item.category)) return 2;
    return 3;
  };
  return items
    .map((item, at) => ({ item, at, group: group(item), first: firstRank.get(item.id) ?? 0 }))
    .sort((a, b) => a.group - b.group || a.first - b.first || a.at - b.at)
    .map(({ item }) => item);
}

/**
 * Turns already-loaded item rows into cards for "Which item is it?" without re-reading the database.
 * Check the role before you call this.
 */
export async function buildPickItems(
  rows: PickSourceRow[],
  options?: {
    locations?: ReadonlyMap<number, string>;
    first?: readonly string[];
    preferCategory?: string | null;
  }
): Promise<PickItem[]> {
  if (rows.length === 0) return [];
  const shown = await withPhotos(rows);
  return orderPickItems(shown, options?.first, options?.preferCategory).map((item) => {
    const title = titleOf(item);
    const place =
      one(item.slot)?.label ??
      one(item.box)?.label ??
      options?.locations?.get(item.slot_id ?? item.box_id ?? 0) ??
      null;
    const where = place && (item.slot_id ? `Slot ${place}` : place);
    return {
      id: item.id,
      refNo: item.ref_no,
      title,
      category: item.category,
      photo: item.photo,
      photoState: photoStateOf(item),
      lines: [`Found at ${item.found_place}, ${formatDate(item.found_on)}`, ...(where ? [where] : [])],
      details: [item.brand, item.description].filter(Boolean).join(". "),
      search: searchTextOf({
        refNo: item.ref_no,
        title,
        category: item.category,
        colours: item.colours,
        brand: item.brand,
        description: item.description ?? null,
        place: item.found_place,
        reporter: one(item.reporter)?.login_id ?? null,
        slot: where,
      }),
    };
  });
}

type Which = { status: "reported" | "stored" } | { ids: string[] };

/**
 * The rows behind "Which item is it?", the one that waits longest first. Only with the person's own session, so it may
 * run beside the role check; build the cards with buildPickItems after the check.
 */
export async function readPickRows(which: Which): Promise<PickSourceRow[]> {
  if ("ids" in which && which.ids.length === 0) return [];
  const supabase = await createClient();
  return readAll<PickSourceRow>((from, to) => {
    const query = supabase.from("items").select(COLUMNS).is("deleted_at", null);
    return ("ids" in which ? query.in("id", which.ids) : query.eq("status", which.status))
      .order("created_at")
      .order("id")
      .range(from, to);
  });
}

/**
 * The cards of "Which item is it?": all items with this status, or these items. The ids in `first` come first, in their
 * order; when `preferCategory` is set, items of that category come next, then related categories; the rest waits longest
 * first. Check the role before you call this.
 */
export async function readPickItems(
  which: Which,
  first: readonly string[] = [],
  preferCategory?: string | null
): Promise<PickItem[]> {
  return buildPickItems(await readPickRows(which), { first, preferCategory });
}
