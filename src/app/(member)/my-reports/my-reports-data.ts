import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReportKind } from "@/components/report-fields/rules";
import type { BadgeTone } from "@/components/ui/badge";
import { itemTitle } from "@/lib/item-title";
import { showsNotice } from "@/lib/notices";

/** The session client, so the database gives only the rows of this person. */
export type Db = Pick<SupabaseClient, "rpc">;
export type PhotoState = "photo" | "none" | "private";
interface Photo {
  src: string | null;
  state: PhotoState;
}

/** A row of my_reports(). */
export interface ReportRow {
  kind: string;
  id: string;
  ref_no: string;
  category: string;
  colours: string[] | null;
  brand: string | null;
  description: string | null;
  place: string;
  happened_on: string;
  status: string;
  created_at: string;
  item_name: string | null;
  has_photo: boolean;
  photo_state: PhotoState;
  received_at: string | null;
  returned_at: string | null;
  found_item_ref: string | null;
  found_at: string | null;
  /** Since 0016. */
  delete_reason?: string | null;
}

export type ReportState = "open" | "matched" | "reported" | "stored" | "returned" | "closed" | "removed";

export interface MyReport {
  kind: ReportKind;
  id: string;
  refNo: string;
  title: string;
  category: string;
  itemName: string | null;
  colours: string[];
  brand: string | null;
  description: string | null;
  place: string;
  happenedOn: string;
  createdAt: string;
  receivedAt: string | null;
  foundAt: string | null;
  returnedAt: string | null;
  /** The stored item that security set beside a lost report. */
  foundItemRef: string | null;
  photo: Photo;
  state: ReportState;
  status: { label: string; tone: BadgeTone };
  /** Why security removed it, in words for the student, or null. */
  removedReason: string | null;
}

const STATUS: Record<ReportState, { label: string; tone: BadgeTone }> = {
  reported: { label: "Waiting for security to receive it", tone: "warning" },
  stored: { label: "At the security office", tone: "info" },
  open: { label: "Open", tone: "info" },
  matched: { label: "Security may have it", tone: "warning" },
  returned: { label: "Returned", tone: "success" },
  closed: { label: "Closed", tone: "neutral" },
  removed: { label: "Removed by security", tone: "neutral" },
};

/** The ready reasons of the staff delete dialog. Any other one is "Other": the words of staff, as typed. */
const REASON_WORDS: Record<string, string> = {
  "Donated or disposed after 90 days": "Nobody collected it within 90 days, so it was donated or thrown away.",
  "Never handed in": "It was never handed in to the security office.",
  Duplicate: "It was a second copy of another report.",
};

/** Null for a row from before 0016, or one that was not deleted. */
export const reasonForStudent = (reason: string | null | undefined): string | null =>
  reason ? (Object.hasOwn(REASON_WORDS, reason) ? REASON_WORDS[reason] : reason) : null;

function stateOf(row: ReportRow): ReportState {
  if (row.status === "removed") return "removed";
  if (row.kind === "found") return row.status === "claimed" ? "returned" : row.status === "stored" ? "stored" : "reported";
  if (row.status === "closed") return row.returned_at ? "returned" : "closed";
  return row.found_at ? "matched" : "open";
}

export function toReport(row: ReportRow): MyReport {
  const kind = row.kind === "lost" ? "lost" : "found";
  const state = stateOf(row);
  return {
    kind,
    id: row.id,
    refNo: row.ref_no,
    title: itemTitle({ category: row.category, itemName: row.item_name, colours: row.colours }),
    category: row.category,
    itemName: row.item_name,
    colours: row.colours ?? [],
    brand: row.brand,
    description: row.description,
    place: row.place,
    happenedOn: row.happened_on,
    createdAt: row.created_at,
    receivedAt: row.received_at,
    foundAt: row.found_at,
    returnedAt: row.returned_at,
    foundItemRef: row.found_item_ref,
    photo: { src: row.has_photo ? `/my-reports/photo/${kind}/${row.id}` : null, state: row.photo_state },
    state,
    status: kind === "lost" && state === "returned" ? { label: "Returned to you", tone: "success" } : STATUS[state],
    removedReason: state === "removed" ? reasonForStudent(row.delete_reason) : null,
  };
}

export interface Step {
  label: string;
  on: string | null;
  state: "done" | "now" | "later";
}

/** What has a date is done, and the first one without a date is what the report waits for. */
export function reportSteps(report: MyReport): Step[] {
  // The second name is for the step that is next: it says what must happen, not that it has happened.
  const steps: [done: string, next: string, on: string | null][] =
    report.kind === "found"
      ? [
          ["Reported", "Reported", report.createdAt],
          ["At the security office", "Hand it in", report.receivedAt],
          ["Back with its owner", "Waiting for its owner", report.returnedAt],
        ]
      : [
          ["Reported", "Reported", report.createdAt],
          ["Security may have it", "Security is looking for it", report.foundAt],
          ["Back with you", "Come and look at it", report.returnedAt],
        ];
  const ended = report.state === "removed" || report.state === "closed";
  const waitsFor = steps.findIndex(([, , on]) => !on);
  return steps.flatMap(([done, next, on], index): Step[] => {
    if (on) return [{ label: done, on, state: "done" }];
    if (ended) return [];
    return [index === waitsFor ? { label: next, on, state: "now" } : { label: done, on, state: "later" }];
  });
}

/** A lost report while it is open, a found one until security has the item. */
export const canWithdraw = ({ state }: Pick<MyReport, "state">) => state === "reported" || state === "open" || state === "matched";
/** Not while security has set an item beside a lost report: they compared it with the words that stand there. */
export const canChange = ({ state }: Pick<MyReport, "state">) => state === "reported" || state === "open";

/** A row of my_requests(). */
interface RequestRow {
  id: string;
  item_id: string;
  ref_no: string;
  category: string;
  colours: string[] | null;
  item_name: string | null;
  found_place: string;
  found_on: string;
  has_photo: boolean;
  photo_state: PhotoState;
  proof: string;
  status: "open" | "ready" | "declined" | "cancelled" | "returned";
  updated_at: string;
  item_deleted: boolean;
  /** Since 0016. */
  delete_reason?: string | null;
}

export interface MyRequest {
  id: string;
  refNo: string;
  title: string;
  category: string;
  foundPlace: string;
  foundOn: string;
  photo: Photo;
  proof: string;
  status: RequestRow["status"];
  /** When security last answered it, or it was asked. */
  updatedAt?: string;
  /** Security deleted the item. */
  itemDeleted?: boolean;
  /** Why, in words for the student, or null. */
  removedReason?: string | null;
}

export type NoticeKind = "found" | "ready" | "declined" | "returned" | "received";

const NOTICE_KINDS = new Set<string>(["found", "ready", "declined", "returned", "received"]);
const isNoticeKind = (kind: string): kind is NoticeKind => NOTICE_KINDS.has(kind);

export interface MyNotice {
  id: string;
  kind: NoticeKind;
  on: string;
  /** True while read_at was null on the server. */
  isNew: boolean;
  /** The person still has to come (from my_notices().active). */
  active: boolean;
  /** Of the item. */
  itemId: string;
  /** Of the item. */
  refNo: string;
  title: string;
  category: string;
  lostRef: string | null;
  photo: Photo;
  itemStatus: "reported" | "stored" | "claimed";
  /** Security deleted the item. */
  itemDeleted: boolean;
  /** Why, in words for the student, or null. */
  removedReason: string | null;
  /** Current state of the person's own report for this notice, or null when it is not in my_reports(). */
  reportState?: ReportState | null;
}

export interface LoadedNotices {
  notices: MyNotice[];
  /** Every unread row's id, including rows that are not shown, so the menu count cannot get stuck. */
  unreadIds: string[];
}

interface NoticeRow {
  id: string;
  kind: string;
  created_at: string;
  read_at: string | null;
  item_id?: string;
  item_ref_no: string;
  category: string;
  colours: string[] | null;
  item_name: string | null;
  lost_report_id?: string | null;
  lost_ref_no: string | null;
  has_photo?: boolean;
  photo_state?: PhotoState;
  item_status?: "reported" | "stored" | "claimed";
  item_deleted?: boolean;
  delete_reason?: string | null;
  active?: boolean;
}

/** All rows of the function, or null when it failed. */
async function read<Row>(db: Db, name: string): Promise<Row[] | null> {
  try {
    const { data, error } = await db.rpc(name);
    if (!error && Array.isArray(data)) return data;
    console.error(`Could not read ${name}`, error?.message);
  } catch (error) {
    console.error(`Could not read ${name}`, error);
  }
  return null;
}

export async function loadReports(db: Db): Promise<MyReport[] | null> {
  const rows = await read<ReportRow>(db, "my_reports");
  // A changed photo keeps its address, and a browser shows a picture that it has already for the same address again.
  const now = `?v=${Date.now().toString(36)}`;
  return (
    rows
      ?.toSorted((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map(toReport)
      .toSorted((a, b) => Number(b.state === "matched") - Number(a.state === "matched"))
      .map((report) => ({ ...report, photo: { ...report.photo, src: report.photo.src && report.photo.src + now } })) ?? null
  );
}

export async function loadRequests(db: Db): Promise<MyRequest[] | null> {
  const rows = await read<RequestRow>(db, "my_requests");
  return (
    rows
      ?.filter(({ status }) => status !== "cancelled")
      .map((row) => ({
        id: row.id,
        refNo: row.ref_no,
        title: itemTitle({ category: row.category, itemName: row.item_name, colours: row.colours }),
        category: row.category,
        foundPlace: row.found_place,
        foundOn: row.found_on,
        photo: { src: row.has_photo ? `/api/photo/${row.item_id}` : null, state: row.photo_state },
        proof: row.proof,
        status: row.status,
        updatedAt: row.updated_at,
        itemDeleted: row.item_deleted,
        removedReason: reasonForStudent(row.delete_reason),
      })) ?? null
  );
}

/**
 * Without what is not true any more: an older request for an item that was asked for again, and a no from security for an
 * item that it later set beside an own lost report. That report then says how it stands.
 */
export function requestsNow(requests: MyRequest[], reports: MyReport[] | null): MyRequest[] {
  const own = new Set(reports?.map(({ foundItemRef }) => foundItemRef));
  return requests.filter(
    ({ refNo, status }, index) =>
      requests.findIndex((newer) => newer.refNo === refNo) === index && !(status === "declined" && own.has(refNo))
  );
}

/**
 * Pairs each notice with the current state of the person's own report across all of my_reports() (not only one page),
 * so hidden or withdrawn reports get no dead link and closed lost reports are not called open.
 */
export function noticesNow(notices: MyNotice[], reports: MyReport[] | null): MyNotice[] {
  const states = new Map(reports?.map(({ refNo, state }) => [refNo, state]));
  return notices.map((notice) => {
    if (notice.kind === "received" || notice.kind === "returned") {
      return { ...notice, reportState: states.get(notice.refNo) ?? null };
    }
    if (notice.kind === "found" || notice.kind === "declined") {
      return { ...notice, reportState: notice.lostRef ? (states.get(notice.lostRef) ?? null) : null };
    }
    return notice;
  });
}

function photoOfNotice(row: NoticeRow, kind: NoticeKind): Photo {
  if (row.item_deleted) return { src: null, state: "none" };
  const state: PhotoState = row.photo_state === "photo" || row.photo_state === "private" ? row.photo_state : "none";
  if (!row.has_photo || state !== "photo" || !row.item_id) return { src: null, state };
  if (kind === "received" || kind === "returned") {
    return { src: `/my-reports/photo/found/${encodeURIComponent(row.item_id)}`, state: "photo" };
  }
  if (row.item_status === "stored") {
    return { src: `/api/photo/${encodeURIComponent(row.item_id)}`, state: "photo" };
  }
  return { src: null, state: "none" };
}

/**
 * Shown notices (active first, then newest first) and all unread ids (including rows that are not shown so the menu
 * count cannot get stuck).
 */
export async function loadNotices(db: Db): Promise<LoadedNotices> {
  const rows = await read<NoticeRow>(db, "my_notices");
  if (!rows) return { notices: [], unreadIds: [] };
  const now = Date.now();
  const unreadIds = rows.filter((row) => !row.read_at && typeof row.id === "string").map((row) => row.id);
  const notices = rows
    .filter((row): row is NoticeRow & { kind: NoticeKind } =>
      isNoticeKind(row.kind) && showsNotice({ kind: row.kind, created_at: row.created_at, active: Boolean(row.active) }, now)
    )
    .toSorted((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)) || Date.parse(b.created_at) - Date.parse(a.created_at))
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      on: row.created_at,
      isNew: !row.read_at,
      active: Boolean(row.active),
      itemId: row.item_id ?? "",
      refNo: row.item_ref_no,
      title: itemTitle({ category: row.category, itemName: row.item_name, colours: row.colours }),
      category: row.category,
      lostRef: row.lost_ref_no,
      photo: photoOfNotice(row, row.kind),
      itemStatus: row.item_status ?? "stored",
      itemDeleted: Boolean(row.item_deleted),
      removedReason: reasonForStudent(row.delete_reason),
    }));
  return { notices, unreadIds };
}
