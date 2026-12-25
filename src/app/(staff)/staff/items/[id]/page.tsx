import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { notFound } from "next/navigation";
import { arrive } from "@/components/arrive";
import { Shape } from "@/components/shapes";
import { OneLine } from "@/components/one-line";
import { requireStaff } from "@/lib/auth";
import { ItemPhoto } from "@/components/item-photo";
import { todayInKualaLumpur } from "@/components/report-fields/rules";
import { likelyReports } from "@/lib/ai/likely";
import { formatDate } from "@/lib/format";
import { itemTitle } from "@/lib/item-title";
import { signedUrl } from "@/lib/photos/store";
import { createClient } from "@/lib/supabase/server";
import {
  daysSinceReceived,
  formatDateTime,
  formatMoney,
  isValidUuid,
} from "../../dates";
import { movePath, moveReason, rowsOrThrow, sortLocationsByLabel, type StaffLocation } from "../../queries";
import { formatColours } from "../../job";
import { DeletedPanel } from "../../deleted-panel";
import { StaffPage } from "../../staff-page";
import { loadShelfSnapshot, readKept, visitorOf, type RequestRow } from "./data";
import { ItemActionsPanel } from "./item-actions-panel";
import { ItemBack } from "./item-back";
import { movedSinceReceive, needsCashReminder, photoStateOf } from "./item-rules";
import type { Person } from "./logic";
import type { RequestView } from "./request-list";

export const dynamic = "force-dynamic";

interface ProfileRow {
  id: string;
  login_id: string;
  full_name: string;
}

interface MovementRow {
  id: number;
  from_label: string | null;
  to_label: string | null;
  reason: string;
  moved_by: string;
  moved_at: string;
}

interface CashRow {
  id: number;
  amount: number | string;
  kind: "received" | "correction";
  reason: string | null;
  recorded_by: string;
  recorded_at: string;
}

interface ClaimRow {
  id: number;
  claimant_name: string;
  claimant_login_id: string;
  photo_path: string | null;
  no_photo_reason: string | null;
  consent: boolean;
  recorded_by: string;
  claimed_at: string;
}

const readStaffItem = cache(async (id: string) => {
  const supabase = await createClient();
  const { data: item, error: itemError } = await supabase
    .from("items")
    .select(
      "id, ref_no, reporter_id, category, item_name, is_cash, colours, brand, description, tags, found_place, found_on, status, received_at, received_by, slot_id, box_id, redacted_path, photo_status, photo_by, photo_note, redaction_boxes, created_at, deleted_at, deleted_by, delete_reason"
    )
    .eq("id", id)
    .maybeSingle();
  if (itemError) throw new Error("Could not read the item", { cause: itemError });
  return item;
});
type StaffItem = NonNullable<Awaited<ReturnType<typeof readStaffItem>>>;

function readRelated(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  return Promise.all([
    loadShelfSnapshot(supabase),
    supabase.from("locations").select("id, kind, label, active"),
    supabase
      .from("movements")
      .select("id, from_label, to_label, reason, moved_by, moved_at")
      .eq("item_id", id)
      .order("moved_at", { ascending: false })
      .order("id", { ascending: false }),
    supabase
      .from("cash_records")
      .select("id, amount, kind, reason, recorded_by, recorded_at")
      .eq("item_id", id)
      .order("recorded_at", { ascending: false })
      .order("id", { ascending: false }),
    supabase
      .from("claims")
      .select(
        "id, claimant_name, claimant_login_id, photo_path, no_photo_reason, consent, recorded_by, claimed_at"
      )
      .eq("item_id", id),
    supabase
      .from("owner_requests")
      .select("id, user_id, guest_name, guest_phone, proof, created_at, status")
      .eq("item_id", id)
      .in("status", ["open", "declined"])
      .order("created_at")
      .order("id"),
    readKept(supabase, id),
  ]);
}
type RelatedData = ReturnType<typeof readRelated>;

/** The item and everything around it, in one round: the related rows do not wait for the item row. */
async function readAll(id: string) {
  const supabase = await createClient();
  const related = readRelated(supabase, id);
  related.catch(() => {}); // unused when the item is missing
  return { supabase, item: await readStaffItem(id), related };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  await requireStaff();
  const { id } = await params;
  if (!isValidUuid(id)) notFound();
  const item = await readStaffItem(id);
  if (!item) notFound();
  return { title: `${item.ref_no} | SunwayFinder` };
}

export default async function StaffItemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  // First the staff check: no database call before it.
  await requireStaff();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!isValidUuid(id)) notFound();

  const { supabase, item, related } = await readAll(id);
  if (!item) notFound();
  return arrive(<Shape path={`/staff/items/${id}`} pressed={null} />, staffItemPage(supabase, item, related, query?.receive === "1"));
}

async function staffItemPage(
  supabase: Awaited<ReturnType<typeof createClient>>,
  item: StaffItem,
  related: RelatedData,
  focusReceive: boolean
) {
  const { id } = item;

  // Start queries that depend only on `item` right away, in parallel with `related`.
  const photoState = photoStateOf(item);
  const mayShowCopy = photoState === "photo" || (item.photo_status === "hidden" && item.photo_by === "staff");
  const coveredUrlPromise =
    item.redacted_path && mayShowCopy ? signedUrl("redacted", item.redacted_path).catch(() => null) : Promise.resolve(null);
  const likelyPromise = item.status === "stored" && !item.deleted_at ? likelyReports(id, item) : Promise.resolve(null);

  const [
    shelfSnapshot,
    locationAnswer,
    movementAnswer,
    cashAnswer,
    claimAnswer,
    requestAnswer,
    keptRow,
  ] = await related;

  const movements = rowsOrThrow<MovementRow>(movementAnswer);
  const cashRecords = rowsOrThrow<CashRow>(cashAnswer);
  const claim = rowsOrThrow<ClaimRow>(claimAnswer)[0] ?? null;
  const askedRows = rowsOrThrow<RequestRow & { status: string }>(requestAnswer);
  const requestRows = askedRows.filter((request) => request.status === "open");
  const askerOf = (request: RequestRow) => request.user_id ?? request.guest_phone;
  const keptId = keptRow?.request?.user_id ?? keptRow?.report?.reporter_id;
  // "Not theirs" can be undone while the item is here, and only once for each person: the newest, if they did not ask again.
  const asking = new Set([...requestRows, ...(keptRow?.request ? [keptRow.request] : [])].map(askerOf));
  const declinedRows =
    item.status === "stored"
      ? [...new Map(askedRows.filter((r) => r.status === "declined" && !asking.has(askerOf(r))).map((r) => [askerOf(r), r])).values()]
      : [];

  const profileIds = new Set<string>([item.reporter_id]);
  if (item.received_by) profileIds.add(item.received_by);
  if (item.deleted_by) profileIds.add(item.deleted_by);
  for (const m of movements) profileIds.add(m.moved_by);
  for (const c of cashRecords) profileIds.add(c.recorded_by);
  if (claim) profileIds.add(claim.recorded_by);
  for (const request of [...requestRows, ...declinedRows]) if (request.user_id) profileIds.add(request.user_id);
  if (keptId) profileIds.add(keptId);

  // The page never has an address of the original: that comes from showOriginalAction. A copy that AI held back stays
  // here too, because something private can still be read on it.
  const [profileAnswer, coveredUrl, claimSignedUrl, likely] = await Promise.all([
    supabase.from("profiles").select("id, login_id, full_name").in("id", Array.from(profileIds)),
    coveredUrlPromise,
    claim?.photo_path ? signedUrl("claims", claim.photo_path).catch(() => null) : null,
    likelyPromise,
  ]);

  const profileById = new Map(
    rowsOrThrow<ProfileRow>(profileAnswer).map((p) => [p.id, p])
  );
  const formatActor = (actorId: string | null) => {
    if (!actorId) return "Unknown";
    const p = profileById.get(actorId);
    return p ? `${p.full_name} (${p.login_id})` : "Unknown";
  };

  const locations = rowsOrThrow<StaffLocation>(locationAnswer);
  const locationById = new Map(locations.map((l) => [l.id, l]));
  const activeBoxes = sortLocationsByLabel(
    locations.filter((l) => l.kind === "box" && l.active)
  ).map((b) => ({ id: b.id, label: b.label }));

  const currentLocationLabel = item.slot_id
    ? locationById.get(item.slot_id)?.label ?? `Slot #${item.slot_id}`
    : item.box_id
      ? locationById.get(item.box_id)?.label ?? `Box #${item.box_id}`
      : item.status === "claimed"
        ? "Handed over"
        : "Not received yet";

  const personOf = (userId: string | null | undefined): Person => {
    const person = userId ? profileById.get(userId) : undefined;
    return { name: person?.full_name ?? "Unknown", loginId: person?.login_id ?? "" };
  };
  const viewOf = (request: RequestRow): RequestView => ({
    id: request.id,
    ...(visitorOf(request) ?? personOf(request.user_id)),
    proof: request.proof,
    asked: formatDateTime(request.created_at),
  });

  const title = itemTitle({ category: item.category, itemName: item.item_name, colours: item.colours });
  const days = item.received_at ? daysSinceReceived(item.received_at) : null;
  const latestCashAmount =
    cashRecords.length > 0 ? Number(cashRecords[0].amount) : null;
  const cashReminder = needsCashReminder(
    { status: item.status, category: item.category, isCash: item.is_cash },
    cashRecords.length
  );

  const facts = (
    <dl className="facts">
              <Fact name="Description" full>
                {item.description || "Not recorded"}
              </Fact>
              <Fact name="Brand">{item.brand || "Not recorded"}</Fact>
              <Fact name={item.colours?.length > 1 ? "Colours" : "Colour"}>
                {formatColours(item.colours ?? [])}
              </Fact>
              {item.status === "stored" && !item.deleted_at && (
                <Fact name={item.slot_id ? "Slot" : "Box"}>
                  <OneLine>
                    {currentLocationLabel}, {days} {days === 1 ? "day" : "days"}
                  </OneLine>
                </Fact>
              )}
              {latestCashAmount !== null && <Fact name="Cash">{formatMoney(latestCashAmount)}</Fact>}
              <Fact name="Reported by">{formatActor(item.reporter_id)}</Fact>
              {item.received_at ? (
                <Fact name="Received by">{formatActor(item.received_by)}</Fact>
              ) : (
                <Fact name="Reported at">{formatDateTime(item.created_at)}</Fact>
              )}
            </dl>
  );
  const places = (
    <ul className="hist">
            {movements.map((move) => (
              <li key={move.id}>
                <b>
                  <OneLine>{movePath(move)}</OneLine>
                </b>
                <p>{moveReason(move.reason)}</p>
                <p className="mut">
                  {formatActor(move.moved_by)}, {formatDateTime(move.moved_at)}
                </p>
              </li>
            ))}
          </ul>
  );
  const claimPanel = claim && (
            <section className="panel do">
              <h2>Given back to {claim.claimant_name}</h2>
              <dl className="facts">
                <Fact name="ID">{claim.claimant_login_id}</Fact>
                <Fact name="Recorded by">{formatActor(claim.recorded_by)}</Fact>
                <Fact name="When">{formatDateTime(claim.claimed_at)}</Fact>
                {claim.no_photo_reason && (
                  <Fact name="No photo, because" full>
                    {claim.no_photo_reason}
                  </Fact>
                )}
              </dl>
              {claim.photo_path && (
                <figure className="cp">
                  <figcaption>Claim photo, only for staff</figcaption>
                  {claimSignedUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={claimSignedUrl} alt={`Claim photo for ${item.ref_no}`} className="object-contain" />
                  ) : (
                    <p className="noimg">The photo could not be loaded.</p>
                  )}
                </figure>
              )}
            </section>
          );

  const header = (
        <div className="title it">
          <ItemBack path={`/staff/items/${id}`} fromHandIn={focusReceive} />
          <div className="ih">
            {/* On a phone the photo stands far below, so a small one is here. */}
            <ItemPhoto size="thumb" src={photoState === "photo" ? coveredUrl : null} alt="" category={item.category} state={photoState} />
            <div className="min-w-0 wrap-anywhere">
              <h1>{title}</h1>
              <p>
                <OneLine>
                  {item.ref_no}. Found at {item.found_place}, {formatDate(item.found_on, { includeYear: true })}
                </OneLine>
              </p>
            </div>
          </div>
        </div>
  );

  if (item.deleted_at) {
    return (
      <StaffPage header={header}>
        <div className="itg">
          <section className="about" aria-label="The item">
            <div className="pic">
              <ItemPhoto size="large" src={coveredUrl} alt={`Photo of ${item.ref_no}`} category={item.category} state={coveredUrl ? "photo" : photoState} />
            </div>
            {facts}
          </section>
          <div>
            <DeletedPanel what="item" reason={item.delete_reason} by={formatActor(item.deleted_by)} at={item.deleted_at} />
            {claimPanel}
            {movements.length > 0 && (
              <section className="panel">
                <h2>Places</h2>
                {places}
              </section>
            )}
          </div>
        </div>
      </StaffPage>
    );
  }

  return (
    <StaffPage header={header}>
      <ItemActionsPanel
        item={{
          id: item.id,
          refNo: item.ref_no,
          title,
          status: item.status,
          category: item.category,
          itemName: item.item_name,
          isCash: item.is_cash,
          colours: item.colours ?? [],
          brand: item.brand,
          description: item.description,
          foundPlace: item.found_place,
          foundOn: item.found_on,
          photoStatus: item.photo_status,
          photoBy: item.photo_by,
          photoNote: item.photo_note,
          photoBoxes: Array.isArray(item.redaction_boxes) ? item.redaction_boxes.length : 0,
          redactedPath: item.redacted_path,
          boxId: item.box_id,
          slotId: item.slot_id,
        }}
        shelf={shelfSnapshot}
        boxes={activeBoxes}
        coveredUrl={coveredUrl}
        place={currentLocationLabel}
        latestCashAmount={latestCashAmount}
        cashMissing={cashReminder}
        days={item.slot_id === null ? null : days}
        moveCount={movements.length}
        requests={requestRows.map(viewOf)}
        declined={declinedRows.map(viewOf)}
        movedSince={movedSinceReceive(movements, currentLocationLabel)}
        hasClaimPhoto={Boolean(claim?.photo_path)}
        focusReceive={focusReceive}
        kept={
          keptRow
            ? {
                ...((keptRow.request && visitorOf(keptRow.request)) ?? personOf(keptId)),
                request: keptRow.request && viewOf(keptRow.request),
                report: keptRow.report && { id: keptRow.report.id, refNo: keptRow.report.ref_no },
              }
            : null
        }
        likely={
          likely?.ok
            ? likely.reports.map(({ reportId, refNo, title, lostPlace, lostOn }) => ({ id: reportId, refNo, title, lostPlace, lostOn }))
            : []
        }
        today={todayInKualaLumpur()}
        facts={facts}
        cashList={
          cashRecords.length > 0 && (
            <ul className="hist">
              {cashRecords.map((record) => (
                <li key={record.id}>
                  <b>{formatMoney(record.amount)}</b>
                  <p>{record.kind === "received" ? "Received" : `Corrected. ${record.reason}`}</p>
                  <p className="mut">
                    {formatActor(record.recorded_by)}, {formatDateTime(record.recorded_at)}
                  </p>
                </li>
              ))}
            </ul>
          )
        }
        history={places}
        claim={claimPanel}
      />
    </StaffPage>
  );
}

function Fact({ name, full, children }: { name: string; full?: boolean; children: ReactNode }) {
  return (
    <div className={full ? "full" : undefined}>
      <dt>{name}</dt>
      <dd className={full ? "whitespace-pre-wrap" : undefined}>{children}</dd>
    </div>
  );
}
