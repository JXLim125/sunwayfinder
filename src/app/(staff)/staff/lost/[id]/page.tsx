import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { arrive } from "@/components/arrive";
import { Shape } from "@/components/shapes";
import { StaffBack } from "@/components/staff-back";
import { OneLine } from "@/components/one-line";
import { ItemPhoto } from "@/components/item-photo";
import { likelyItems } from "@/lib/ai/likely";
import { requireStaff } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { signedUrl } from "@/lib/photos/store";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime, isValidUuid } from "../../dates";
import { orderPickItems, readPickItems } from "../../pick-items";
import { formatColours, titleOf } from "../../job";
import { DeletedPanel } from "../../deleted-panel";
import { StaffPage } from "../../staff-page";
import { FoundPanel } from "./found-panel";

export const dynamic = "force-dynamic";

type One<T> = T | T[] | null | undefined;
function one<T>(value: One<T>): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

interface ReporterRow {
  id: string;
  login_id: string;
  full_name: string;
}

interface ReportRow {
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
  deleted_at: string | null;
  delete_reason: string | null;
  reporter?: One<ReporterRow>;
  deleter?: One<ReporterRow>;
}

const readReport = cache(async (id: string): Promise<ReportRow | null> => {
  if (!isValidUuid(id)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("lost_reports")
    .select(
      "id, ref_no, reporter_id, category, item_name, colours, brand, description, lost_place, lost_on, photo_path, status, found_item_id, created_at, deleted_at, delete_reason, reporter:profiles!reporter_id(id, login_id, full_name), deleter:profiles!deleted_by(id, login_id, full_name)"
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Could not read the lost report", { cause: error });
  return data as ReportRow | null;
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  await requireStaff();
  const report = await readReport((await params).id);
  if (!report) notFound();
  return { title: `${report.ref_no} | SunwayFinder` };
}

export default async function LostReportPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const report = await readReport((await params).id);
  if (!report) notFound();
  return arrive(<Shape path={`/staff/lost/${report.id}`} pressed={null} />, lostReportPage(report));
}

async function lostReportPage(report: ReportRow) {
  const choosing = report.status === "open" && !report.found_item_id && !report.deleted_at;
  // Everything here needs the report and nothing else, so it all goes in one round.
  const [likely, stored, found, photoUrl] = await Promise.all([
    choosing ? likelyItems(report.id, report) : null,
    choosing ? readPickItems({ status: "stored" }) : [],
    readPickItems({ ids: report.found_item_id ? [report.found_item_id] : [] }),
    report.photo_path ? signedUrl("lost", report.photo_path).catch(() => null) : null,
  ]);
  const reporter = one(report.reporter);
  const deleter = one(report.deleter);
  // Every stored item can be chosen: closest matches first, then same category, then related categories, then the rest.
  const closest = likely?.ok ? likely.matches.map((match) => match.itemId) : [];
  const candidates = choosing ? orderPickItems(stored, closest, report.category) : [];

  const owner = reporter?.full_name ?? "the owner";
  return (
    <StaffPage
      header={
        <div className="title it">
          <StaffBack path={`/staff/lost/${report.id}`} />
          <div className="min-w-0 wrap-anywhere">
            <h1>{titleOf(report)}</h1>
            <p>
              <OneLine>
                {report.ref_no}. Lost at {report.lost_place}, {formatDate(report.lost_on, { includeYear: true })}
              </OneLine>
            </p>
          </div>
        </div>
      }
    >
      <div className="itg">
        <section className="about" aria-label="The lost report">
          <h2>What {owner} wrote</h2>
          <div className="pic">
            <ItemPhoto
              size="large"
              src={photoUrl}
              alt={`Photo of ${report.ref_no}`}
              category={report.category}
              state={report.photo_path ? "photo" : "none"}
            />
          </div>
          <dl className="facts">
            <div className="full">
              <dt>Description</dt>
              <dd className="whitespace-pre-wrap">{report.description || "Not recorded"}</dd>
            </div>
            <div>
              <dt>Brand</dt>
              <dd>{report.brand || "Not recorded"}</dd>
            </div>
            <div>
              <dt>{(report.colours?.length ?? 0) > 1 ? "Colours" : "Colour"}</dt>
              <dd>{formatColours(report.colours ?? [])}</dd>
            </div>
            <div>
              <dt>Reported by</dt>
              <dd>{reporter ? `${reporter.full_name} (${reporter.login_id})` : "Unknown"}</dd>
            </div>
            <div>
              <dt>Reported at</dt>
              <dd>{formatDateTime(report.created_at)}</dd>
            </div>
          </dl>
        </section>
        {report.deleted_at ? (
          <DeletedPanel
            what="lost report"
            reason={report.delete_reason}
            by={deleter ? `${deleter.full_name} (${deleter.login_id})` : "Unknown"}
            at={report.deleted_at}
          />
        ) : (
          <FoundPanel
            report={{ id: report.id, refNo: report.ref_no, closed: report.status === "closed" }}
            owner={owner}
            found={found[0] ?? null}
            candidates={candidates}
            closest={candidates.filter((item) => closest.includes(item.id)).length}
          />
        )}
      </div>
    </StaffPage>
  );
}
