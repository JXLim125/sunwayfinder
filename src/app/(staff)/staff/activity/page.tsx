import type { Metadata } from "next";
import { arrive } from "@/components/arrive";
import { Shape } from "@/components/shapes";
import { Pager, pageOf } from "@/components/ui/pager";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { photoStateOf } from "../items/[id]/item-rules";
import { OrderLinks } from "../order-links";
import { signedUrls, withPhotos } from "../photo-urls";
import { activityRef, EARLIEST, firstParam, LATEST, rowsOrThrow, WITHOUT_A_THING } from "../queries";
import { StaffPage } from "../staff-page";
import { HistoryList, type HistoryEntry } from "./history-list";
import { HistoryLive } from "./history-live";
import { HistoryMore, type HistoryCash, type HistoryMove } from "./history-more";
import {
  buildHistoryRows,
  type ActivityLogRow,
  type HistoryItem,
  type HistoryLostReport,
  type HistoryProfile,
  VISITOR,
} from "./history-undo";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  await requireStaff();
  return { title: "History | SunwayFinder" };
}

const PATH = "/staff/activity";
const PAGE_SIZE = 10;

type One<T> = T | T[] | null | undefined;
function one<T>(value: One<T>): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

type Person = One<{ login_id: string; full_name: string }>;
const personName = (person: Person): string => {
  const row = one(person);
  return row ? `${row.full_name} (${row.login_id})` : "Unknown";
};

type RawItemRow = Omit<HistoryItem, "place"> & { slot?: One<{ label: string }>; box?: One<{ label: string }> };
type RawCashRow = Omit<HistoryCash, "by"> & { item_id: string; recorder?: Person };
type RawMoveRow = Omit<HistoryMove, "by"> & { item_id: string; mover?: Person };

function groupByItem<T extends { item_id: string }>(rows: T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) groups.set(row.item_id, [...(groups.get(row.item_id) ?? []), row]);
  return groups;
}

interface RawRequestRow {
  id: string;
  item_id: string;
  guest_name: string | null;
  guest_phone: string | null;
  status: string;
  requester?: Person;
}

type RawSearchParams = Record<string, string | string[] | undefined>;

function historyUrl(latest: boolean, page = 1): string {
  const params = new URLSearchParams();
  params.set("order", latest ? LATEST : EARLIEST);
  if (page > 1) params.set("page", String(page));
  return `${PATH}?${params}`;
}

const ITEM_UNDO_ACTIONS = ["delete_items", "withdraw_report", "receive_item", "record_claim", "answer_request"];
const LOST_UNDO_ACTIONS = ["delete_lost_reports", "mark_lost_found", "withdraw_report"];
/** The lines of a lost report have its number only in their text, so all of these are read. */
const LOST_LATER_ACTIONS = [...LOST_UNDO_ACTIONS, "restore_deleted"];
const LATER = "id, action, item_id, detail, undo";
const DETAILS = "id, ref_no, category, item_name, colours, brand, description, status, deleted_at";

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireStaff();
  return arrive(<Shape path="/staff/activity" pressed={null} />, historyPage(await searchParams));
}

async function historyPage({ page: rawPage, order }: RawSearchParams) {
  const latest = firstParam(order) !== EARLIEST;
  const supabase = await createClient();
  const read = (from: number, to: number) =>
    supabase
      .from("activity_log")
      .select("id, actor_id, action, item_id, detail, at, undo")
      .is("hidden_at", null).not("action", "in", WITHOUT_A_THING)
      .order("at", { ascending: !latest })
      .order("id", { ascending: !latest })
      .range(from, to - 1);

  // The page that is asked for is read together with the count. It is mostly there. The database refuses a range that
  // starts after the last row, and then the last page is read.
  const asked = pageOf(rawPage, Infinity, PAGE_SIZE);
  const [{ count, error }, answer] = await Promise.all([
    supabase.from("activity_log").select("id", { count: "exact", head: true }).is("hidden_at", null).not("action", "in", WITHOUT_A_THING),
    read(asked.from, asked.to),
  ]);
  if (error) throw new Error("Could not count the history", { cause: error });
  const { page, pages, from, to } = pageOf(rawPage, count ?? 0, PAGE_SIZE);
  const logs = rowsOrThrow<ActivityLogRow>(page === asked.page ? answer : await read(from, to));

  const actorIds = Array.from(new Set(logs.map((l) => l.actor_id)));
  const itemIds = Array.from(new Set(logs.map((l) => l.item_id).filter((id): id is string => Boolean(id))));
  const lostRefs = Array.from(
    new Set(
      logs
        .map((l) => activityRef(l.detail ?? "").ref)
        .filter((ref): ref is string => Boolean(ref && ref.startsWith("L-")))
    )
  );
  const itemIdsOf = (...actions: string[]) => [
    ...new Set(logs.filter((l) => actions.includes(l.action) && l.item_id).map((l) => l.item_id!)),
  ];
  const receiveItemIds = itemIdsOf("receive_item");
  const claimItemIds = itemIdsOf("record_claim");
  // The line of a claim names a person of a request only when the item was kept for another one.
  const keptClaims = logs.filter((l) => l.action === "record_claim" && l.item_id && l.detail?.includes("; was kept for "));
  const requestItemIds = [
    ...new Set([...itemIdsOf("receive_item", "answer_request", "undo_answer"), ...keptClaims.map((l) => l.item_id!)]),
  ];

  // What came after the oldest line that may have Undo.
  const undoable = logs.filter((l) => l.item_id && (l.undo || ITEM_UNDO_ACTIONS.includes(l.action)));
  const lostUndoable = logs.filter((l) => LOST_UNDO_ACTIONS.includes(l.action));
  const oldest = (rows: ActivityLogRow[]) => Math.min(...rows.map((l) => l.id));
  const placeIds = (key: "slot_id" | "box_id") => logs.map((l) => l.undo?.[key]).filter((id): id is number => typeof id === "number");
  const oldSlots = placeIds("slot_id");
  const oldPlaces = [...oldSlots, ...placeIds("box_id")];

  const empty = Promise.resolve({ data: [], error: null });

  // All enrichment reads run side by side in one round trip (no query per row).
  const [
    profileAnswer,
    itemAnswer,
    lostByRefAnswer,
    linkedLostAnswer,
    movementsAnswer,
    cashAnswer,
    claimsAnswer,
    requestsAnswer,
    itemLaterAnswer,
    lostLaterAnswer,
    takenAnswer,
    placesAnswer,
  ] = await Promise.all([
    actorIds.length > 0 ? supabase.from("profiles").select("id, login_id, full_name").in("id", actorIds) : empty,
    itemIds.length > 0
      ? supabase
          .from("items")
          .select(`${DETAILS}, found_place, found_on, photo_status, redacted_path, slot_id, box_id, slot:locations!slot_id(label), box:locations!box_id(label)`)
          .in("id", itemIds)
      : empty,
    lostRefs.length > 0
      ? supabase
          .from("lost_reports")
          .select(`${DETAILS}, lost_place, lost_on, photo_path, found_item_id`)
          .in("ref_no", lostRefs)
      : empty,
    receiveItemIds.length > 0
      ? supabase
          .from("lost_reports")
          .select("id, found_item_id")
          .in("found_item_id", receiveItemIds)
          .is("deleted_at", null)
      : empty,
    itemIds.length > 0
      ? supabase
          .from("movements")
          .select("id, item_id, from_label, to_label, reason, moved_at, mover:profiles!moved_by(login_id, full_name)")
          .in("item_id", itemIds)
          .order("id", { ascending: false })
      : empty,
    itemIds.length > 0
      ? supabase
          .from("cash_records")
          .select("id, item_id, amount, reason, recorded_at, recorder:profiles!recorded_by(login_id, full_name)")
          .in("item_id", itemIds)
          .order("id")
      : empty,
    claimItemIds.length > 0
      ? supabase.from("claims").select("item_id, photo_path, claimant_name, claimant_login_id").in("item_id", claimItemIds)
      : empty,
    requestItemIds.length > 0
      ? supabase
          .from("owner_requests")
          .select("id, item_id, guest_name, guest_phone, status, requester:profiles!user_id(login_id, full_name)")
          .in("item_id", requestItemIds)
      : empty,
    undoable.length > 0
      ? supabase
          .from("activity_log")
          .select(LATER)
          .in("item_id", [...new Set(undoable.map((l) => l.item_id!))])
          .gte("id", oldest(undoable))
          .order("id", { ascending: false })
      : empty,
    lostUndoable.length > 0
      ? supabase
          .from("activity_log")
          .select(LATER)
          .in("action", LOST_LATER_ACTIONS)
          .gte("id", oldest(lostUndoable))
          .order("id", { ascending: false })
      : empty,
    oldSlots.length > 0 ? supabase.from("items").select("slot_id").in("slot_id", oldSlots) : empty,
    oldPlaces.length > 0 ? supabase.from("locations").select("id, label").in("id", oldPlaces).eq("active", true) : empty,
  ]);

  const profiles = new Map(rowsOrThrow<HistoryProfile>(profileAnswer).map((p) => [p.id, p]));
  const itemRows: HistoryItem[] = rowsOrThrow<RawItemRow>(itemAnswer).map(({ slot, box, ...item }) => ({
    ...item,
    place: one(slot)?.label ?? one(box)?.label ?? null,
  }));
  const items = new Map(itemRows.map((item) => [item.id, item]));
  const lostByRef = new Map(rowsOrThrow<HistoryLostReport>(lostByRefAnswer).map((r) => [r.ref_no, r]));
  const linkedLostItemIds = new Set(
    rowsOrThrow<{ found_item_id: string | null }>(linkedLostAnswer)
      .map((r) => r.found_item_id)
      .filter((id): id is string => Boolean(id))
  );

  const movementsByItem = groupByItem(
    rowsOrThrow<RawMoveRow>(movementsAnswer).map(({ mover, ...move }) => ({ ...move, by: personName(mover) }))
  );
  const cashByItem = groupByItem(
    rowsOrThrow<RawCashRow>(cashAnswer).map(({ recorder, ...cash }) => ({ ...cash, by: personName(recorder) }))
  );
  const claimsByItem = new Map(
    rowsOrThrow<{ item_id: string; photo_path: string | null; claimant_name: string; claimant_login_id: string }>(claimsAnswer).map((c) => [
      c.item_id,
      { hasPhoto: Boolean(c.photo_path), person: `${c.claimant_name} (${c.claimant_login_id})` },
    ])
  );

  const requestsByItem = groupByItem(
    rowsOrThrow<RawRequestRow>(requestsAnswer).map(({ requester, guest_name, guest_phone, ...request }) => ({
      ...request,
      login_id: guest_phone ? VISITOR + guest_phone : (one(requester)?.login_id ?? ""),
      full_name: guest_name ?? one(requester)?.full_name ?? "",
    }))
  );

  const rows = buildHistoryRows({
    logs,
    laterRows: [...rowsOrThrow<ActivityLogRow>(itemLaterAnswer), ...rowsOrThrow<ActivityLogRow>(lostLaterAnswer)],
    profiles,
    items,
    lostByRef,
    linkedLostItemIds,
    movementsByItem,
    cashItemIds: new Set(cashByItem.keys()),
    claimsByItem,
    requestsByItem,
    takenSlots: new Set(rowsOrThrow<{ slot_id: number }>(takenAnswer).map((item) => item.slot_id)),
    activePlaces: new Map(rowsOrThrow<{ id: number; label: string }>(placesAnswer).map((place) => [place.id, place.label])),
  });

  const lostReports = [...lostByRef.values()];
  const [withPhoto, lostUrls] = await Promise.all([
    // The public address refuses a deleted item, so its photo gets a signed address for staff.
    withPhotos(itemRows.map((item) => ({ ...item, status: item.deleted_at ? "deleted" : item.status }))),
    signedUrls("lost", lostReports.map((report) => report.photo_path).filter((path) => path !== null)),
  ]);
  const itemPhotos = new Map(withPhoto.map((item) => [item.id, item.photo]));
  const reports = new Map(lostReports.map((report) => [report.id, report]));

  const entries: HistoryEntry[] = rows.map((row, i) => {
    const { action } = logs[i];
    const item = row.thing === "found" ? items.get(row.thingId!) : undefined;
    const report = row.thing === "lost" ? reports.get(row.thingId!) : undefined;
    const thing = item ?? report;
    return {
      ...row,
      photo: item ? (itemPhotos.get(item.id) ?? null) : (lostUrls.get(report?.photo_path ?? null) ?? null),
      photoState: item ? photoStateOf(item) : report?.photo_path ? "photo" : "none",
      more: (
        <HistoryMore
          row={row}
          thing={thing ?? null}
          deleted={action === "delete_items" || action === "delete_lost_reports"}
          cash={item ? (cashByItem.get(item.id) ?? []) : null}
          moves={item ? (movementsByItem.get(item.id) ?? []).toReversed() : null}
        />
      ),
    };
  });

  const initialStamp = latest && page === 1 ? `${count ?? 0}:${logs[0]?.id ?? 0}` : null;

  return (
    <StaffPage
      title="History"
      intro="What staff did, and when. What was deleted is here too."
      action={<OrderLinks latest={latest} href={(turned) => historyUrl(turned)} />}
    >
      <section className="panel" aria-label="History">
        <HistoryLive initialStamp={initialStamp} />
        {/* A new page or order starts without the message of the last press. */}
        <HistoryList key={historyUrl(latest, page)} rows={entries} />
        <Pager label="History pages" page={page} pages={pages} href={(n) => historyUrl(latest, n)} />
      </section>
    </StaffPage>
  );
}
