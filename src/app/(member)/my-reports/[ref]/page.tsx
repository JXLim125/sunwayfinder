import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackToList } from "@/app/(public)/items/[ref]/back-to-list";
import { SECURITY_HAS_IT } from "@/components/report-fields/rules";
import { Icon } from "@/components/icon";
import { ItemPhoto } from "@/components/item-photo";
import Link from "@/components/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireMember } from "@/lib/auth";
import { likelyItemsForOwner } from "@/lib/ai/likely";
import { formatCategory, formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { LostMatchesPanel } from "../../lost-matches-panel";
import { GetBackSteps, HandInSteps } from "../../next-steps";
import { canChange, canWithdraw, loadNotices, loadReports, loadRequests, reportSteps, type MyNotice, type MyReport } from "../my-reports-data";
import { HideButton, WithdrawButton } from "../report-buttons";
import "../../member.css";

export async function generateMetadata({ params }: PageProps<"/my-reports/[ref]">): Promise<Metadata> {
  const { ref } = await params;
  return { title: `${/^[FL]-\d+$/.test(ref) ? ref : "Report"} | SunwayFinder` };
}

export default async function ReportPage({ params, searchParams }: PageProps<"/my-reports/[ref]">) {
  // my_reports() uses the caller's session and refuses anyone who is not logged in; requireMember() still redirects before anything is sent.
  const [{ id: userId }, { ref }, { changed }, [reports, requests, { notices }]] = await Promise.all([
    requireMember(),
    params,
    searchParams,
    createClient().then((db) => Promise.all([loadReports(db), loadRequests(db), loadNotices(db)])),
  ]);
  if (!reports) throw new Error("Could not load the report"); // error.tsx offers to try again
  // Only own reports are in the list, so one of somebody else is the same as one that is not there.
  const report = reports.find(({ refNo }) => refNo === ref);
  if (!report) notFound();
  const matchedNotice =
    report.state === "matched"
      ? (notices.find((n) => n.kind === "found" && n.lostRef === report.refNo && n.refNo === report.foundItemRef) ?? null)
      : null;
  // The matches offer no Yes for an item that waits for an answer. Without the requests they offer it, and security still says no twice.
  const askedRefs = (requests ?? []).filter(({ status }) => status === "open" || status === "ready").map(({ refNo }) => refNo);

  const day = (date: string) => formatDate(date, { includeYear: true });
  const found = report.kind === "found";
  const facts: [label: string, value: string | null, full?: boolean][] = [
    ["Category", formatCategory(report.category)],
    ["What it is", report.itemName],
    [report.colours.length === 1 ? "Colour" : "Colours", formatCategory(report.colours.join(", "))],
    ["Brand", report.brand],
    [found ? "Date found" : "Date lost", day(report.happenedOn)],
    ["Reported", day(report.createdAt)],
    [found ? "Where you found it" : "Where you lost it", report.place, true],
    ["Description", report.description, true],
  ];

  return (
    <div className="wrap mid">
      <BackToList />
      <div className={`rep-h ${report.kind}`}>
        <h1>{report.title}</h1>
        <p className="row">
          <span className="kind">{found ? "Found" : "Lost"}</span>
          <span className="ref">{report.refNo}</span>
          <Badge tone={report.status.tone}>{report.status.label}</Badge>
        </p>
      </div>

      <ol className="steps" aria-label="State of the report">
        {reportSteps(report).map((step, index) => (
          <li key={step.label} className={{ done: "ok", now: "now", later: undefined }[step.state]} aria-current={step.state === "now" ? "step" : undefined}>
            {step.state === "done" ? <Icon name="tick" size={28} /> : <i>{index + 1}</i>}
            <span>
              {step.label}
              {step.state === "done" && <span className="sr">, done</span>}
            </span>
            {step.on && <time dateTime={step.on}>{formatDate(step.on)}</time>}
          </li>
        ))}
      </ol>

      <NextStep report={report} userId={userId} changed={changed !== undefined} askedRefs={askedRefs} matchedNotice={matchedNotice} />

      <Card as="section">
        <div className="row between mb-5">
          <h2>Details</h2>
          {canChange(report) && (
            <Button href={`/my-reports/${report.refNo}/edit`} variant="secondary" size="sm">
              Edit
            </Button>
          )}
        </div>
        <p className="mut -mt-3 mb-5">
          {report.state === "stored"
            ? `${SECURITY_HAS_IT} Security may have corrected these details.`
            : "Security may have corrected these details."}
        </p>
        <div className="rep-g">
          <div>
            <ItemPhoto src={report.photo.src} alt={`Your photo: ${report.title}`} category={report.category} state={report.photo.state} size="large" />
            {found && report.photo.state === "photo" && (
              <p className="hint mt-2">Others see only a copy of this photo, with private details covered. While the covering is not done yet, they see it blurred.</p>
            )}
          </div>
          <dl className="facts content-start">
            {facts.map(([label, value, full]) =>
              value ? (
                <div key={label} className={full ? "full" : undefined}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ) : null
            )}
          </dl>
        </div>
      </Card>

      {canWithdraw(report) && <WithdrawButton {...pick(report)} />}
    </div>
  );
}

/** The buttons run in the browser, so they get only what they need. */
const pick = ({ kind, id, refNo, title }: MyReport) => ({ kind, id, refNo, title });

/** What to do now. */
function NextStep({
  report,
  userId,
  changed,
  askedRefs,
  matchedNotice,
}: {
  report: MyReport;
  userId: string;
  changed: boolean;
  askedRefs: string[];
  matchedNotice: MyNotice | null;
}) {
  switch (report.state) {
    case "reported":
      return (
        <Card as="section" className="next-p">
          <h2>Hand it in</h2>
          <HandInSteps refNo={report.refNo} />
        </Card>
      );
    case "stored":
      return (
        <Card as="section" className="next-p">
          <h2>Nothing to do</h2>
          <p className="mt-2.5">Security keeps it until its owner comes. You get a notice here when it goes back.</p>
        </Card>
      );
    case "matched": {
      const foundRef = report.foundItemRef;
      const isPublic = matchedNotice && !matchedNotice.itemDeleted && matchedNotice.itemStatus === "stored";
      const itemHref = isPublic ? `/items/${encodeURIComponent(matchedNotice.refNo)}` : null;
      return (
        <Card as="section" tone="butter">
          <h2>This may be yours</h2>
          <p className="mt-2.5">
            Security thinks that the item <b className="whitespace-nowrap">{foundRef}</b> belongs to this report. Please come and look at it.
          </p>
          {matchedNotice && (
            <div className="matched-item">
              {itemHref ? (
                <Link href={itemHref} className="matched-photo" aria-label={`See ${matchedNotice.title}, ${matchedNotice.refNo}`}>
                  <ItemPhoto
                    src={matchedNotice.photo.src}
                    alt={matchedNotice.title}
                    category={matchedNotice.category}
                    state={matchedNotice.photo.state}
                    size="large"
                    first
                  />
                </Link>
              ) : (
                <div className="matched-photo">
                  <ItemPhoto
                    src={matchedNotice.photo.src}
                    alt={matchedNotice.title}
                    category={matchedNotice.category}
                    state={matchedNotice.photo.state}
                    size="large"
                    first
                  />
                </div>
              )}
              <div className="matched-info">
                <h3>{matchedNotice.title}</h3>
                <p className="ref">{matchedNotice.refNo}</p>
                {itemHref && (
                  <Button href={itemHref} variant="secondary" size="sm">
                    See item
                  </Button>
                )}
              </div>
            </div>
          )}
          <GetBackSteps refNo={foundRef ?? report.refNo} />
        </Card>
      );
    }
    case "open":
      // It was just changed, and its photo counts too. That needs the AI, so the browser asks for it.
      if (changed && report.photo.src) return <LostMatchesPanel key="changed" reportId={report.id} hasPhoto askedRefs={askedRefs} />;
      return (
        <Suspense
          fallback={
            <Card as="section" className="next-p">
              <h2>Looking for it</h2>
              <p role="status" className="mt-2.5">
                Comparing your report with the items at the security office…
              </p>
              <div className="poss">
                <Skeleton shape="card" count={3} />
              </div>
            </Card>
          }
        >
          <Compare report={report} userId={userId} askedRefs={askedRefs} />
        </Suspense>
      );
    case "returned":
      return (
        <Card as="section" className="next-p">
          <h2>{report.kind === "found" ? "Thank you" : "You have it back"}</h2>
          <p className="mt-2.5">
            {report.kind === "found" ? "The item went back to its owner. There is nothing more to do." : "This report is closed. There is nothing more to do."}
          </p>
        </Card>
      );
    case "closed":
      return (
        <Card as="section" className="next-p">
          <h2>This report is closed</h2>
          <p className="mt-2.5">If you still miss your item, make a new report.</p>
          <Button href="/report?kind=lost" variant="secondary" className="mt-5">
            File a lost report
          </Button>
        </Card>
      );
    case "removed":
      return (
        <Card as="section" className="next-p">
          <h2>Security removed this report</h2>
          {report.removedReason && <p className="mt-2.5 wrap-anywhere">Reason: {report.removedReason}</p>}
          <p className="mt-2.5 mb-5">
            It leaves your list by itself after 7 days, or now with the button.
          </p>
          <HideButton {...pick(report)} />
        </Card>
      );
  }
}

/** The words are compared on each visit. That needs no AI, so it does not count. */
async function Compare({ report, userId, askedRefs }: { report: MyReport; userId: string; askedRefs: string[] }) {
  const likely = await likelyItemsForOwner(userId, report.id, {
    category: report.category,
    item_name: report.itemName,
    colours: report.colours,
    brand: report.brand,
    description: report.description,
    lost_on: report.happenedOn,
  });
  return (
    <LostMatchesPanel
      reportId={report.id}
      hasPhoto={report.photo.src !== null}
      askedRefs={askedRefs}
      first={likely.ok ? likely : { ok: false, error: "Could not compare the items right now. Please try again." }}
    />
  );
}
