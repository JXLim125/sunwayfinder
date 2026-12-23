export interface StaffLocation {
  id: number;
  kind: "shelf" | "box";
  label: string;
  active: boolean;
}

export interface ShelfItemSummary {
  id: string;
  ref_no: string;
  title: string;
  slot_id: number;
  slot_label: string;
  received_at: string;
}

const LABEL_COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

export function sortLocationsByLabel<T extends { label: string }>(
  locations: readonly T[]
): T[] {
  return [...locations].sort((a, b) => LABEL_COLLATOR.compare(a.label, b.label));
}

/** From here an item leaves the shelf for a box. */
export const BOX_AFTER_DAYS = 30;
/** From here nobody comes for it any more: donate it or dispose of it. */
export const OLD_AFTER_DAYS = 90;

/**
 * Matches the database rule in receive_item: lowest received_at, then lowest ref_no.
 */
export function findOldestShelfItem(
  items: readonly ShelfItemSummary[]
): ShelfItemSummary | null {
  if (items.length === 0) return null;
  const sorted = [...items].sort((a, b) => {
    const timeDiff =
      new Date(a.received_at).getTime() - new Date(b.received_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return a.ref_no.localeCompare(b.ref_no);
  });
  return sorted[0] ?? null;
}

export function firstParam(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" ? value.trim() : "";
}

/** In the address of a list that is turned around. Without it the earliest day comes first (except History, which starts latest first). */
export const LATEST = "latest";
/** Lines about no item and no report. The database keeps them; History shows only what can be opened. */
export const WITHOUT_A_THING = "(download_items,set_shelf_size)";

export const EARLIEST = "earliest";

/** By the day, then by the number. `latest` turns the whole list around. */
export function inOrder<T extends { ref_no: string }>(rows: readonly T[], dayOf: (row: T) => string, latest: boolean): T[] {
  const way = latest ? -1 : 1;
  return [...rows].sort(
    (a, b) => way * (Date.parse(dayOf(a)) - Date.parse(dayOf(b)) || LABEL_COLLATOR.compare(a.ref_no, b.ref_no))
  );
}

/** The address of a list, with only what is on. */
export function listUrl(
  path: string,
  { page = 1, latest, ...filters }: { page?: number; latest: boolean; [filter: string]: string | number | boolean | undefined }
): string {
  const params = new URLSearchParams(Object.entries(filters).flatMap(([name, value]) => (value ? [[name, String(value)]] : [])));
  if (latest) params.set("order", LATEST);
  if (page > 1) params.set("page", String(page));
  return params.size > 0 ? `${path}?${params}` : path;
}

/** True when every word of the search is in one of the fields. */
export function matchesSearch(
  fields: ReadonlyArray<string | null | undefined>,
  search: string
): boolean {
  const text = fields.filter(Boolean).join(" ").toLowerCase();
  return search.toLowerCase().split(/\s+/).every((word) => text.includes(word));
}

const ROWS_PER_READ = 1000;

/**
 * Reads all rows, because one answer of the database stops at 1000. Give the query a fixed order.
 * shortcut: the dashboard and the lost list search in memory, move the search to SQL at some 5000 rows.
 */
export async function readAll<T>(
  read: (
    from: number,
    to: number
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const from = rows.length;
    const page = rowsOrThrow<T>(await read(from, from + ROWS_PER_READ - 1));
    rows.push(...page);
    if (page.length < ROWS_PER_READ) return rows;
  }
}

/** A failed read must reach the error page: as "no rows" it would look like an empty shelf. */
export function rowsOrThrow<T>(answer: {
  data: unknown;
  error: { message: string } | null;
}): T[] {
  if (answer.error) {
    throw new Error("Could not read staff data", { cause: answer.error });
  }
  return (answer.data ?? []) as T[];
}

const ACTIVITY_LABELS = new Map([
  ["receive_item", "Received"],
  ["record_claim", "Given back"],
  ["move_to_slot", "Moved"],
  ["move_to_box", "Moved"],
  ["edit_item", "Details changed"],
  ["edit_report", "Report changed"],
  ["correct_category", "Category changed"],
  ["correct_cash", "Cash corrected"],
  ["decide_photo", "Photo shown or hidden"],
  ["set_item_photo", "Photo added or replaced"],
  ["save_photo_review", "Photo checked by AI"],
  ["log_original_view", "Original photo opened"],
  ["answer_request", "Request answered"],
  ["mark_lost_found", "Found"],
  ["withdraw_report", "Withdrawn"],
  ["delete_items", "Deleted"],
  ["delete_lost_reports", "Deleted"],
  ["restore_deleted", "Restored"],
  ["undo_change", "Change undone"],
  ["undo_claim", "Give back undone"],
  ["undo_receive", "Receive undone"],
  ["undo_answer", "Answer undone"],
  ["unmark_lost_found", "Found undone"],
  ["download_items", "List downloaded"],
  ["set_shelf_size", "Shelf size changed"],
]);

/** Two actions have two meanings, and the text of the line says which. */
const EXACT_LABELS = new Map([
  ["decide_photo approved", "Photo shown"],
  ["decide_photo hidden", "Photo hidden"],
  ["set_item_photo photo added", "Photo added"],
  ["set_item_photo photo replaced", "Photo replaced"],
]);

/** The action of a line of History. `rest` is its text without the number. */
export function activityLabel(action: string, rest = ""): string {
  return EXACT_LABELS.get(`${action} ${rest}`) ?? ACTIVITY_LABELS.get(action) ?? action.replaceAll("_", " ");
}

/** "F-0048 from A-03: test" starts with the number that has a column of its own. */
export function activityRef(detail: string): { ref: string | null; rest: string } {
  const [, ref, rest] = /^([FL]-\d+)(?::|\s|$)\s*([\s\S]*)$/.exec(detail) ?? [];
  return ref ? { ref, rest } : { ref: null, rest: detail };
}

export interface Move {
  from_label: string | null;
  to_label: string | null;
  reason: string;
}

export function movePath(move: Move): string {
  if (move.reason === "deleted" || move.reason === "receive_undone") return `Out of ${move.from_label}`;
  if (move.from_label === null) return `Placed in ${move.to_label}`;
  return `${move.from_label} to ${move.to_label ?? "claimant"}`;
}

const MOVE_REASONS = new Map([
  ["received", "Received"],
  ["shelf_full", "Moved, the shelf was full"],
  ["moved_to_box", "Moved to box"],
  ["moved_to_slot", "Moved to a slot"],
  ["claim_undone", "The claim was undone"],
  ["claimed", "Claimed"],
  ["deleted", "Deleted"],
  ["receive_undone", "The receive was undone"],
  ["restored", "Restored after a delete"],
  ["move_undone", "The move was undone"],
]);

export function moveReason(reason: string): string {
  return MOVE_REASONS.get(reason) ?? reason.replaceAll("_", " ");
}

/** What the restore confirm step says about the way an item or lost report comes back. */
export function restoreComesBack(isItem: boolean, status: string): string {
  if (!isItem) return `comes back as ${status === "open" ? "an open" : "a closed"} lost report, in the list of its reporter.`;
  if (status === "stored") return "goes back on the shelf: to its old slot or box, or else the first free one.";
  if (status === "claimed") return "comes back as given back.";
  return "comes back as waiting for security.";
}
