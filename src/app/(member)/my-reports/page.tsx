import type { Metadata } from "next";
import { arrive } from "@/components/arrive";
import { Icon } from "@/components/icon";
import { MyReportsHead } from "@/components/page-heads";
import { MyReportsRows } from "@/components/public-shapes";
import { requireMember } from "@/lib/auth";
import { Lists } from "./lists";

const REF_RE = /^[FL]-\d{1,9}$/;
/** The report in ?withdrawn=, only when it is a report number. */
const withdrawnRef = (value: string | string[] | undefined) => {
  const raw = (Array.isArray(value) ? value[0] : value) ?? "";
  return REF_RE.test(raw) ? raw : null;
};

// The title says it to a screen reader: Next's route announcer reads the new title after a page change in the browser, and
// a screen reader reads it when the page is opened anew. A live region that comes in already filled is not read.
export async function generateMetadata({ searchParams }: PageProps<"/my-reports">): Promise<Metadata> {
  const withdrawn = withdrawnRef((await searchParams).withdrawn);
  return { title: `${withdrawn ? `Report ${withdrawn} withdrawn. ` : ""}My reports | SunwayFinder` };
}

export default async function MyReportsPage({ searchParams }: PageProps<"/my-reports">) {
  const { id } = await requireMember(); // before anything is sent, so a visitor gets a real redirect
  const params = await searchParams;
  const withdrawn = withdrawnRef(params.withdrawn);

  return (
    <div className="wrap mid">
      <MyReportsHead />
      {withdrawn && (
        // <Alert variant="success"> without its role="status": the title says it already, a live region would say it twice.
        <div className="alert success mt-4">
          <Icon name="success" size={22} />
          <div>
            <p>Report {withdrawn} withdrawn.</p>
          </div>
        </div>
      )}
      {await arrive(<MyReportsRows />, lists(params, id))}
    </div>
  );
}

const lists = async (params: Awaited<PageProps<"/my-reports">["searchParams"]>, userId: string) => (
  <div className="arrive">{await Lists({ params, userId })}</div>
);
