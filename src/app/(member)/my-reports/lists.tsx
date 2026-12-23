import Link from "@/components/link";
import { Icon } from "@/components/icon";
import { ItemPhoto } from "@/components/item-photo";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { pageOf, Pager } from "@/components/ui/pager";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { AskedItems } from "./asked-items";
import { loadNotices, loadReports, loadRequests, noticesNow, requestsNow, type MyReport } from "./my-reports-data";
import { NoticesPanel } from "./notices-panel";
import "../member.css";

const PER_PAGE = 10;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
// Without JavaScript the toggle buttons cannot open a closed part, so show both parts.
const NO_SCRIPT =
  '.mr-fold-body[data-closed]{grid-template-rows:1fr;opacity:1;visibility:visible}.mr-fold-ic{display:none}';

export async function Lists({
  params,
  userId = "",
}: {
  params: Record<string, string | string[] | undefined>;
  userId?: string;
}) {
  const db = await createClient();
  const [{ notices, unreadIds }, requests, reports] = await Promise.all([loadNotices(db), loadRequests(db), loadReports(db)]);

  return (
    <>
      <noscript>
        <style>{NO_SCRIPT}</style>
      </noscript>
      {(notices.length > 0 || unreadIds.length > 0) && (
        <NoticesPanel notices={noticesNow(notices, reports)} unreadIds={unreadIds} userId={userId} />
      )}
      {requests === null ? (
        <Alert variant="error" title="Could not load the items you asked for">
          <p>Please load the page again.</p>
        </Alert>
      ) : (
        <AskedItems requests={requestsNow(requests, reports)} asked={one(params.asked)} userId={userId} />
      )}
      {/* Takes the focus when the last item above is cancelled. */}
      <div id="reports" tabIndex={-1}>
        <Reports reports={reports} rawPage={params.page} />
      </div>
    </>
  );
}

function Reports({ reports, rawPage }: { reports: MyReport[] | null; rawPage: string | string[] | undefined }) {
  if (reports === null) {
    return (
      <div className="mr-part">
        <Alert variant="error" title="Could not load your reports">
          <p>Please load the page again.</p>
        </Alert>
      </div>
    );
  }
  if (reports.length === 0) {
    return (
      <EmptyState
        title="You have not made any reports yet"
        description="When you report a lost or found item, it will appear here with its reference number and current status."
        action={<Button href="/report">Report an item</Button>}
      />
    );
  }
  const { page, pages, from, to } = pageOf(rawPage, reports.length, PER_PAGE);
  return (
    <section className="mr-part" aria-labelledby="reports-heading">
      <h2 id="reports-heading">Reports you made</h2>
      <ul>
        {reports.slice(from, to).map((report, index) => (
          <li key={report.refNo}>
            <Row report={report} first={index < 4} />
          </li>
        ))}
      </ul>
      <Pager label="Report pages" page={page} pages={pages} href={(n) => `/my-reports?page=${n}`} />
    </section>
  );
}

function Row({ report, first }: { report: MyReport; first: boolean }) {
  const day = formatDate(report.happenedOn, { includeYear: true });
  return (
    <Link href={`/my-reports/${report.refNo}`} className="mr-row">
      <ItemPhoto src={report.photo.src} alt="" category={report.category} state={report.photo.state} size="thumb" first={first} />
      <div className={report.kind}>
        <p className="row">
          <span className="kind">{report.kind === "found" ? "Found" : "Lost"}</span>
          <span className="ref">{report.refNo}</span>
        </p>
        <h3>{report.title}</h3>
        <p className="mut">
          {report.place}
          {day && <>, <span className="whitespace-nowrap">{day}</span></>}
        </p>
        {report.removedReason && <p className="mut wrap-anywhere">Reason: {report.removedReason}</p>}
        <Badge tone={report.status.tone} className="min-[700px]:hidden">
          {report.status.label}
        </Badge>
      </div>
      <Badge tone={report.status.tone} className="max-[699.98px]:hidden">
        {report.status.label}
      </Badge>
      <Icon name="next" size={22} />
    </Link>
  );
}
