import type { BadgeTone } from "@/components/ui/badge";
import { formatCategory, formatDate } from "@/lib/format";
import { itemTitle } from "@/lib/item-title";
import { formatDateTime } from "../dates";
import { categoryChangeMakesDetailsPublic, movedSinceReceive, undoReceiveBlock } from "../items/[id]/item-rules";
import { activityLabel, activityRef, restoreComesBack } from "../queries";
import { changesOf, LINE_MOST, lineOf, shortened, toneOf, type HistoryChange } from "./history-words";

export interface ActivityLogRow {
  id: number;
  actor_id: string;
  action: string;
  item_id: string | null;
  detail: string | null;
  at: string;
  /** The old values that undo_change needs. It has storage paths, so it stays on the server. */
  undo?: Readonly<Record<string, unknown>> | null;
}

type LaterRow = Pick<ActivityLogRow, "id" | "action" | "item_id" | "detail" | "undo">;

export interface HistoryProfile {
  id: string;
  login_id: string;
  full_name: string;
}

interface HistoryThing {
  id: string;
  ref_no: string;
  category: string;
  item_name: string | null;
  colours: string[] | null;
  brand: string | null;
  description: string | null;
  status: string;
  deleted_at: string | null;
}

export interface HistoryItem extends HistoryThing {
  found_place: string;
  found_on: string;
  /** The label of its slot or box. */
  place: string | null;
  slot_id: number | null;
  box_id: number | null;
  photo_status: string;
  redacted_path: string | null;
}

export interface HistoryLostReport extends HistoryThing {
  lost_place: string;
  lost_on: string;
  photo_path: string | null;
  found_item_id: string | null;
}

export interface HistoryRequest {
  id: string;
  /** Of a visitor as the log writes it: "visitor:" and the phone number. */
  login_id: string;
  full_name: string;
  status: string;
}

export type HistoryUndo =
  | {
      kind: "restore";
      targetKind: "found" | "lost";
      targetId: string;
      refNo: string;
      title: string;
      comesBack: string;
      hasPhoto: boolean;
      /** By the student, which erased the photo. */
      withdrawn: boolean;
    }
  | {
      /** undo_change of 0018: a move, a category, a change of details or a photo decision. */
      kind: "undo_change";
      entry: number;
      itemId: string;
      title: string;
      comesBack: string;
      done: string;
    }
  | {
      kind: "undo_receive";
      itemId: string;
      refNo: string;
      place: string;
      hasCash: boolean;
    }
  | {
      kind: "undo_claim";
      itemId: string;
      refNo: string;
      hasClaimPhoto: boolean;
    }
  | {
      kind: "undo_answer";
      requestId: string;
      refNo: string;
      answer: "ready" | "declined";
      person: string;
      /** Only of a visitor, who has no notice. */
      phone: string | null;
    }
  | {
      kind: "unmark_lost_found";
      reportId: string;
      lostRefNo: string;
      itemRefNo: string;
    };

export interface HistoryRowView {
  id: number;
  label: string;
  tone: BadgeTone;
  /** The name of the item, or of what the line is about. */
  name: string;
  href: string | null;
  refNo: string | null;
  /** At most LINE_MOST letters. */
  line: string;
  /** The whole text of the line when `line` is its short form and no change holds it. */
  whole: string | null;
  where: string | null;
  staff: string;
  day: string;
  time: string;
  /** For the drawing without a photo. Null when the line is about no item. */
  category: string | null;
  thing: "found" | "lost" | null;
  thingId: string | null;
  changes: HistoryChange[];
  undo: HistoryUndo | null;
  /** Without this line the deleted item or report cannot come back, and its kept photo is erased. */
  endsRestore: boolean;
}

export interface HistoryData {
  logs: readonly ActivityLogRow[];
  /** The rows of the same items and reports from the oldest line of this page on, hidden ones too: what is newer takes Undo away. */
  laterRows: readonly LaterRow[];
  profiles: ReadonlyMap<string, HistoryProfile>;
  items: ReadonlyMap<string, HistoryItem>;
  lostByRef: ReadonlyMap<string, HistoryLostReport>;
  /** Item IDs currently linked to a non-deleted lost report (found_item_id). */
  linkedLostItemIds: ReadonlySet<string>;
  /** Movements ordered newest first (matching movedSinceReceive). */
  movementsByItem: ReadonlyMap<string, ReadonlyArray<{ reason: string; to_label: string | null }>>;
  cashItemIds: ReadonlySet<string>;
  claimsByItem: ReadonlyMap<string, { hasPhoto: boolean; person: string }>;
  requestsByItem: ReadonlyMap<string, readonly HistoryRequest[]>;
  /** Of the slots that a move on this page came from: the ones with an item in them now. */
  takenSlots: ReadonlySet<number>;
  /** Slots and boxes that are in use, with their labels. */
  activePlaces: ReadonlyMap<number, string>;
}

/** Stands before the phone number of a visitor in a line (0019_visitor_claims.sql). */
export const VISITOR = "visitor:";

/** "visitor:0123456789" in a line, in words. */
const idInWords = (loginId: string) => loginId.replace(VISITOR, "visitor, ");

export function parseAnswerDetail(detail: string): { ref: string; answer: "ready" | "declined"; loginId: string } | null {
  const match = /^(F-\d+)\s+(ready|declined)\s+for\s+(\S+)$/.exec(detail.trim());
  if (!match) return null;
  return { ref: match[1], answer: match[2] as "ready" | "declined", loginId: match[3] };
}

export function parseMarkFoundDetail(detail: string): { lostRef: string; itemRef: string } | null {
  const match = /^(L-\d+)\s+is\s+(F-\d+)$/.exec(detail.trim());
  if (!match) return null;
  return { lostRef: match[1], itemRef: match[2] };
}

/** Key identifying the specific thing an undoable row acts on, so only the newest row for that thing gets Undo. */
function undoScopeKey(row: LaterRow): string | null {
  const detail = row.detail ?? "";
  switch (row.action) {
    // One thing for all four: a restore or a withdrawal after a delete is what counts then.
    case "delete_items":
    case "delete_lost_reports":
    case "restore_deleted":
    case "withdraw_report":
      return `gone:${row.item_id ?? activityRef(detail).ref}`;
    case "receive_item":
    case "record_claim":
      return row.item_id ? `${row.action}:${row.item_id}` : null;
    case "answer_request": {
      if (!row.item_id) return null;
      const parsed = parseAnswerDetail(detail);
      return parsed ? `answer_request:${row.item_id}:${parsed.loginId}` : null;
    }
    case "mark_lost_found": {
      const parsed = parseMarkFoundDetail(detail);
      return parsed ? `mark_lost_found:${parsed.lostRef}` : null;
    }
    default:
      return null;
  }
}

function buildMaxIdMap(rows: readonly LaterRow[]): Map<string, number> {
  const maxByKey = new Map<string, number>();
  for (const row of rows) {
    const key = undoScopeKey(row);
    if (!key) continue;
    const prev = maxByKey.get(key);
    if (prev === undefined || row.id > prev) {
      maxByKey.set(key, row.id);
    }
  }
  return maxByKey;
}

const MOVES = ["move_to_slot", "move_to_box"];
const BLOCKS_MOVE = [...MOVES, "receive_item", "undo_receive", "record_claim", "undo_claim", "delete_items", "restore_deleted", "withdraw_report"];
const BLOCKS_PHOTO = ["decide_photo", "set_item_photo", "save_photo_review", "edit_report"];

/** True when something newer changed the same thing. The table "WHAT IS NEWER" at the top of 0018_history_and_free_text.sql. */
function overtaken(entry: ActivityLogRow, laterRows: readonly LaterRow[]): boolean {
  return laterRows.some((row) => {
    if (row.item_id !== entry.item_id || row.id <= entry.id) return false;
    const kind = String(row.undo?.kind ?? row.action);
    if (MOVES.includes(entry.action)) return BLOCKS_MOVE.includes(kind);
    if (entry.action === "decide_photo") return BLOCKS_PHOTO.includes(kind) || row.undo?.photo_changed === true;
    return kind === entry.action || kind === "edit_report";
  });
}

/** What undo_change (0018) would do with this row, or null when it would refuse. */
function changeUndo(entry: ActivityLogRow, changes: HistoryChange[], data: HistoryData): HistoryUndo | null {
  const saved = entry.undo;
  const item = entry.item_id ? data.items.get(entry.item_id) : null;
  if (!saved || !item || item.deleted_at || item.status === "claimed" || overtaken(entry, data.laterRows)) return null;
  const ref = item.ref_no;
  const undo = (title: string, comesBack: string, done = `The change of ${ref} is undone.`): HistoryUndo => ({
    kind: "undo_change",
    entry: entry.id,
    itemId: item.id,
    title,
    comesBack: saved.photo_changed === true ? `${comesBack} The photo goes back to how it was, if nobody changed it since.` : comesBack,
    done,
  });

  if (MOVES.includes(entry.action)) {
    const slot = saved.slot_id as number | null;
    const place = data.activePlaces.get(slot ?? (saved.box_id as number));
    // receive_item on a full shelf moves this item too, and writes that on the other item.
    const stillThere = item.slot_id === saved.to_slot_id && item.box_id === saved.to_box_id;
    if (item.status !== "stored" || !stillThere || !place || (slot !== null && data.takenSlots.has(slot))) return null;
    return undo(
      `Undo the move of ${ref}?`,
      `It goes back from ${item.place} to ${place}. Put the item there too.`,
      `The move is undone. Put ${ref} in ${place}.`
    );
  }
  if (entry.action === "correct_category") {
    const old = String(saved.category);
    const open = categoryChangeMakesDetailsPublic(item, old) && (item.brand || item.description);
    return undo(
      `Undo the new category of ${ref}?`,
      `The category is ${formatCategory(old)} again.${open ? " Everybody can then read its brand and description." : ""}`
    );
  }
  if (entry.action === "edit_item") {
    const back = changes.map(({ name, before }) => {
      const is = `${name} ${name === "Colours" ? "are" : "is"}`;
      return before === "Nothing" ? `${is} empty again.` : `${is} “${before}” again.`;
    });
    return undo(`Undo the change of ${ref}?`, back.join(" "));
  }
  if (entry.action === "decide_photo") {
    if (item.photo_status === "none") return null;
    // Only the covered copy that was public before may be public again.
    if (saved.photo_status === "approved" && item.redacted_path !== saved.redacted_path) return null;
    return undo(
      `Undo “${activityLabel(entry.action, activityRef(entry.detail ?? "").rest)}” of ${ref}?`,
      saved.photo_status === "approved"
        ? "Everybody sees the covered photo again."
        : saved.photo_status === "pending"
          ? "Only security and admin see the photo, until it is checked again."
          : "Only security and admin see the photo again."
    );
  }
  return null; // also undo_change itself: its `undo` only names what was undone
}

function resolveUndo(
  entry: ActivityLogRow,
  changes: HistoryChange[],
  data: HistoryData,
  maxByKey: ReadonlyMap<string, number>
): HistoryUndo | null {
  const key = undoScopeKey(entry);
  if (!key) return changeUndo(entry, changes, data);
  if (maxByKey.get(key) !== entry.id) return null;

  const detail = entry.detail ?? "";

  // A line about a lost report has no item_id, only the number in its text.
  const withdrawn = entry.action === "withdraw_report";
  if (entry.action === "delete_items" || (withdrawn && entry.item_id)) {
    const item = entry.item_id ? data.items.get(entry.item_id) : null;
    if (!item || !item.deleted_at) return null;
    return {
      kind: "restore",
      targetKind: "found",
      targetId: item.id,
      refNo: item.ref_no,
      title: itemTitle({ category: item.category, itemName: item.item_name, colours: item.colours }),
      comesBack: restoreComesBack(true, item.status),
      hasPhoto: item.photo_status !== "none",
      withdrawn,
    };
  }

  if (entry.action === "delete_lost_reports" || withdrawn) {
    const { ref } = activityRef(detail);
    const report = ref ? data.lostByRef.get(ref) : null;
    if (!report || !report.deleted_at) return null;
    return {
      kind: "restore",
      targetKind: "lost",
      targetId: report.id,
      refNo: report.ref_no,
      title: itemTitle({ category: report.category, itemName: report.item_name, colours: report.colours }),
      comesBack: restoreComesBack(false, report.status),
      hasPhoto: report.photo_path !== null,
      withdrawn,
    };
  }

  if (entry.action === "receive_item") {
    const item = entry.item_id ? data.items.get(entry.item_id) : null;
    if (!item || item.deleted_at || item.status !== "stored" || !item.place) return null;
    const movements = data.movementsByItem.get(item.id) ?? [];
    const requests = data.requestsByItem.get(item.id) ?? [];
    const asked = requests.filter((r) => r.status === "open").length;
    const kept = requests.some((r) => r.status === "ready") || data.linkedLostItemIds.has(item.id);
    const movedSince = movedSinceReceive(movements, item.place);
    if (undoReceiveBlock({ status: item.status, movedSince, asked, kept }) !== null) return null;
    return {
      kind: "undo_receive",
      itemId: item.id,
      refNo: item.ref_no,
      place: item.place,
      hasCash: data.cashItemIds.has(item.id),
    };
  }

  if (entry.action === "record_claim") {
    const item = entry.item_id ? data.items.get(entry.item_id) : null;
    if (!item || item.deleted_at || item.status !== "claimed") return null;
    return {
      kind: "undo_claim",
      itemId: item.id,
      refNo: item.ref_no,
      hasClaimPhoto: data.claimsByItem.get(item.id)?.hasPhoto ?? false,
    };
  }

  if (entry.action === "answer_request") {
    const item = entry.item_id ? data.items.get(entry.item_id) : null;
    if (!item || item.deleted_at || item.status !== "stored") return null;
    const parsed = parseAnswerDetail(detail);
    if (!parsed) return null;
    const requests = data.requestsByItem.get(item.id) ?? [];
    const matches = requests.filter((r) => r.login_id === parsed.loginId && r.status === parsed.answer);
    // Safety: if it cannot be known for sure which request this row is about, show no Undo.
    if (matches.length !== 1) return null;
    const target = matches[0];
    const alreadyAsked = requests.some(
      (r) => r.login_id === target.login_id && r.id !== target.id && (r.status === "open" || r.status === "ready")
    );
    if (alreadyAsked) return null;
    return {
      kind: "undo_answer",
      requestId: target.id,
      refNo: item.ref_no,
      answer: parsed.answer,
      person: target.full_name ? `${target.full_name} (${idInWords(target.login_id)})` : target.login_id,
      phone: target.login_id.startsWith(VISITOR) ? target.login_id.slice(VISITOR.length) : null,
    };
  }

  if (entry.action === "mark_lost_found") {
    const parsed = parseMarkFoundDetail(detail);
    if (!parsed || !entry.item_id) return null;
    const report = data.lostByRef.get(parsed.lostRef);
    if (!report || report.deleted_at || report.status !== "open" || report.found_item_id !== entry.item_id) return null;
    return {
      kind: "unmark_lost_found",
      reportId: report.id,
      lostRefNo: report.ref_no,
      itemRefNo: parsed.itemRef,
    };
  }

  return null;
}

const titleOf = (thing: HistoryThing | null | undefined): string | null =>
  thing ? itemTitle({ category: thing.category, itemName: thing.item_name, colours: thing.colours }) : null;

/** What a line is about when it is about no item. */
const NAMES = new Map([
  ["set_shelf_size", "Shelf"],
  ["download_items", "All items"],
]);

/** The person of an answer or of a claim, when it is known for sure. */
function personOf(entry: ActivityLogRow, data: HistoryData, newest: boolean): string | null {
  if (!entry.item_id) return null;
  // The claim is replaced by a newer one, so an older line must not get its name.
  if (entry.action === "record_claim") return newest ? (data.claimsByItem.get(entry.item_id)?.person ?? null) : null;
  return askerOf(entry, data);
}

/** The person whose ID or phone number ends the line of an answer, or of a claim of an item that was kept for another one. */
function askerOf(entry: ActivityLogRow, data: HistoryData): string | null {
  const loginId = / for (\S+)$/.exec(entry.detail ?? "")?.[1];
  if (!entry.item_id || !loginId) return null;
  // One phone can ask twice with two names, and then it is not known which one the line means.
  const names = new Set(data.requestsByItem.get(entry.item_id)?.filter((r) => r.login_id === loginId).map((r) => r.full_name));
  const [name] = names;
  if (names.size === 1 && name) return `${name} (${idInWords(loginId)})`;
  return loginId.startsWith(VISITOR) ? idInWords(loginId) : null;
}

export function buildHistoryRows(data: HistoryData): HistoryRowView[] {
  const maxByKey = buildMaxIdMap(data.laterRows);

  return data.logs.map((entry) => {
    const actor = data.profiles.get(entry.actor_id);
    const item = entry.item_id ? (data.items.get(entry.item_id) ?? null) : null;
    const { ref, rest } = activityRef(entry.detail ?? "");
    const lost = ref?.startsWith("L-") ? (data.lostByRef.get(ref) ?? null) : null;
    // A line about a lost report and an item starts with the number of the report.
    const thing = lost ?? item;

    const edited = entry.action === "edit_item" && item && !overtaken(entry, data.laterRows);
    const changes = changesOf(entry.action, rest, entry.undo ?? null, edited ? { ...item } : null);
    const newest = maxByKey.get(undoScopeKey(entry) ?? "") === entry.id;
    const undo = resolveUndo(entry, changes, data, maxByKey);
    const [day, time] = formatDateTime(entry.at).split(", ");
    const label = activityLabel(entry.action, rest);
    const said = lineOf(entry.action, rest, { person: personOf(entry, data, newest), otherTitle: lost ? titleOf(item) : null, keptFor: askerOf(entry, data), changes });
    // "Photo replaced" once is enough.
    const whole = said === label ? "" : said;
    const line = shortened(whole, LINE_MOST);

    return {
      id: entry.id,
      label,
      tone: toneOf(entry.action),
      name: titleOf(thing) ?? NAMES.get(entry.action) ?? ref ?? "–",
      href: !thing ? null : lost ? `/staff/lost/${lost.id}` : `/staff/items/${thing.id}`,
      refNo: thing?.ref_no ?? ref,
      line,
      whole: line === whole ? null : whole,
      where: lost
        ? `Lost at ${lost.lost_place}, ${formatDate(lost.lost_on)}`
        : item
          ? `Found at ${item.found_place}, ${formatDate(item.found_on)}`
          : null,
      staff: actor ? `${actor.full_name} (${actor.login_id})` : "Unknown",
      day,
      time: time ?? "",
      category: thing?.category ?? null,
      thing: lost ? "lost" : item ? "found" : null,
      thingId: thing?.id ?? null,
      changes,
      undo,
      endsRestore: undo?.kind === "restore",
    };
  });
}
