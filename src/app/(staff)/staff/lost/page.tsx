import type { Metadata } from "next";
import { arrive } from "@/components/arrive";
import { Shape } from "@/components/shapes";
import Link from "@/components/link";
import { Icon } from "@/components/icon";
import { ItemPhoto } from "@/components/item-photo";
import { OneLine } from "@/components/one-line";
import { SearchForm } from "@/components/search-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import { Pager, pageOf } from "@/components/ui/pager";
import { requireStaff } from "@/lib/auth";
import { formatCategory, formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { CATEGORIES } from "@/lib/types";
import { DeleteList, SelectRow } from "../delete-dialog";
import { OrderLinks } from "../order-links";
import { firstParam, inOrder, LATEST, listUrl, matchesSearch, readAll } from "../queries";
import { titleOf } from "../job";
import { signedUrls } from "../photo-urls";
import { StaffPage } from "../staff-page";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  await requireStaff();
  return { title: "Lost reports | SunwayFinder" };
}

const PATH = "/staff/lost";
const PAGE_SIZE = 10;

type One<T> = T | T[] | null | undefined;
function one<T>(value: One<T>): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

interface ProfileRow {
  id: string;
  login_id: string;
  full_name: string;
}

interface LostReportRow {
  id: string;
  ref_no: string;
  reporter_id: string;
  category: string;
  item_name: string | null;
  colours: string[] | null;
  brand: string | null;
  description: string | null;
  lost_place: string;
  lost_on: string;
  photo_path: string | null;
  status: "open" | "closed";
  found_item_id: string | null;
  created_at: string;
  reporter?: One<ProfileRow>;
  found_item?: One<{ id: string; ref_no: string }>;
}

/** With none the line has no number: the empty list below says that there are none. */
function lostIntro(count: number): string {
  if (count === 0) return "When an item fits a report, press Found, and the student is told.";
  const who = count === 1 ? "1 report from someone" : `${count} reports from people`;
  return `${who} who lost something: press Found when an item fits, and the student is told.`;
}

type RawSearchParams = Record<string, string | string[] | undefined>;

export default async function StaffLostReportsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  await requireStaff(); // before any read: a visitor never reaches the database
  return arrive(<Shape path="/staff/lost" pressed={null} />, lostPage(await searchParams, readReports()));
}

/** Every lost report that is not deleted, with its reporter and the number of the item it was found as. */
async function readReports() {
  const supabase = await createClient();
  return readAll<LostReportRow>((from, to) =>
    supabase
      .from("lost_reports")
      .select(
        "id, ref_no, reporter_id, category, item_name, colours, brand, description, lost_place, lost_on, photo_path, status, found_item_id, created_at, reporter:profiles!reporter_id(id, login_id, full_name), found_item:items!found_item_id(id, ref_no)"
      )
      .is("deleted_at", null) // an admin can read deleted rows
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
}

async function lostPage(rawParams: RawSearchParams, read: Promise<LostReportRow[]>) {
  const q = firstParam(rawParams.q);
  const rawCategory = firstParam(rawParams.category);
  const category = (CATEGORIES as readonly string[]).includes(rawCategory)
    ? rawCategory
    : "";
  const latest = firstParam(rawParams.order) === LATEST;
  const filters = { q, category, latest };

  const reports = await read;

  const filtered = reports.filter((report) => {
    if (category && report.category !== category) return false;
    const reporter = one(report.reporter);
    return matchesSearch(
      [
        report.ref_no,
        report.category,
        report.item_name,
        ...(report.colours ?? []),
        report.brand,
        report.description,
        report.lost_place,
        report.status,
        reporter?.full_name,
        reporter?.login_id,
      ],
      q
    );
  });

  const { page, pages, from, to } = pageOf(rawParams.page, filtered.length, PAGE_SIZE);
  const shown = inOrder(filtered, (report) => report.created_at, latest).slice(from, to);

  const photoUrls = await signedUrls(
    "lost",
    shown.map((report) => report.photo_path).filter((path) => path !== null)
  );

  return (
    <StaffPage
      title="Lost reports"
      intro={lostIntro(filtered.length)}
      action={<OrderLinks latest={latest} byReport href={(turned) => listUrl(PATH, { ...filters, latest: turned })} />}
    >
      <SearchForm
        // The fields are filled once, so a new address needs new fields.
        key={JSON.stringify(filters)}
        action={PATH}
        className="tools"
      >
        {latest && <input type="hidden" name="order" value={LATEST} />}
        <Field
          className="grow"
          label="Search"
          name="q"
          type="search"
          autoComplete="off"
          defaultValue={q}
          placeholder="Ref, item, place, person…"
        />
        <Select
          label="Category"
          name="category"
          defaultValue={category}
          options={[
            { value: "", label: "All categories" },
            ...CATEGORIES.map((cat) => ({ value: cat, label: formatCategory(cat) })),
          ]}
        />
        <Button type="submit">Search</Button>
        {(q || category) && (
          <Button href={listUrl(PATH, { latest })} variant="secondary">
            Clear
          </Button>
        )}
      </SearchForm>

      <section className="panel" id="list" aria-label="Lost reports">
        <DeleteList
          // As in All items: no ticks on a new page, and the message stays when the last page is deleted.
          key={JSON.stringify([filters, firstParam(rawParams.page)])}
          kind="lost"
          targets={shown.map((report) => ({
            id: report.id,
            refNo: report.ref_no,
            title: titleOf(report),
            open: report.status === "open",
            asked: false,
            cash: null,
          }))}
        >
          {filtered.length === 0 ? (
            <EmptyState
              plain
              title="No lost reports found"
              description={
                q || category
                  ? "Try a different word, or clear the search."
                  : "Reports from people who lost something appear here."
              }
            />
          ) : (
            <ul className="reports">
              {shown.map((report) => (
                <Report
                  key={report.id}
                  report={report}
                  reporter={one(report.reporter) ?? undefined}
                  photoUrl={photoUrls.get(report.photo_path) ?? null}
                  foundRef={one(report.found_item)?.ref_no ?? null}
                />
              ))}
            </ul>
          )}
        </DeleteList>
        <Pager
          label="Lost report pages"
          page={page}
          pages={pages}
          href={(n) => `${listUrl(PATH, { ...filters, page: n })}#list`}
        />
      </section>
    </StaffPage>
  );
}

function Report({
  report,
  reporter,
  photoUrl,
  foundRef,
}: {
  report: LostReportRow;
  reporter?: ProfileRow;
  photoUrl: string | null;
  /** The item that security found for it. */
  foundRef: string | null;
}) {
  const open = report.status === "open" && !foundRef;
  return (
    <li>
      <SelectRow id={report.id} refNo={report.ref_no} />
      {/* The title is the same link for the keyboard and for screen readers. */}
      <Link href={`/staff/lost/${report.id}`} tabIndex={-1} aria-hidden="true">
        <ItemPhoto
          size="thumb"
          src={photoUrl}
          alt={`Photo for ${report.ref_no}`}
          category={report.category}
          state={report.photo_path ? "photo" : "none"}
        />
      </Link>
      <div className="wrap-anywhere">
        <p className="row">
          <strong>
            <Link href={`/staff/lost/${report.id}`}>{titleOf(report)}</Link>
          </strong>
          {report.brand && <span className="mut">{report.brand}</span>}
          <Badge className="code" tone={foundRef ? "success" : open ? "info" : "neutral"}>
            {foundRef ? `${report.status === "open" ? "Found" : "Given back"}: ${foundRef}` : open ? "Open" : "Closed"}
          </Badge>
        </p>
        {report.description && <p className="whitespace-pre-wrap">{report.description}</p>}
        <p className="mut">
          <OneLine>
            Lost at {report.lost_place}, {formatDate(report.lost_on)}
          </OneLine>
        </p>
        <p className="mut">
          <span className="code">{report.ref_no}.</span> {reporter ? `${reporter.full_name} (${reporter.login_id})` : "Unknown"}
        </p>
      </div>
      <p className="day">
        <span className="mut">Reported</span> {formatDate(report.created_at)}
      </p>
      {open && (
        <Button href={`/staff/lost/${report.id}`} variant="secondary" className="found" aria-label={`Found ${report.ref_no}`}>
          Found
        </Button>
      )}
      <Button type="submit" name="only" value={report.id} variant="quiet" className="shrink-0" aria-label={`Delete ${report.ref_no}`}>
        <Icon name="bin" size={20} />
        <span className="far">Delete</span>
      </Button>
    </li>
  );
}
