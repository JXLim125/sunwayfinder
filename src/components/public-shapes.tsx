import type { ReactNode } from "react";
import { GreyList } from "@/app/(public)/(home)/grey-list";
import { Hero } from "@/app/(public)/(home)/hero";
import { loginReason, type LoginReason } from "@/app/login/login-reason";
import { CategoryNav } from "./category-nav";
import { ItemShape } from "./item-shape";
import { FindHead, ItemsBack, LoginCardFrame, MyReportsHead, ReportBack, ReportHead, ReportsBack } from "./page-heads";
import { Skeleton } from "./ui/skeleton";

// The grey shape of every page: what does not come from the database stands there already, the rest is grey and has
// the size of what comes. going.tsx shows it from the press on, arrive.tsx while a new page is being sent.

/**
 * The shape of the page at this address. `pressed` is the link that was pressed. Every visitor loads this file, so it
 * does not name the staff area: shapes.tsx adds those pages, as `other`.
 */
export function PublicShape({ path, pressed, other }: { path: string; pressed: Element | null; other?: ReactNode }) {
  return (
    <div className="shape">
      <p role="status" className="sr">
        Loading…
      </p>
      {shapeOf(path, pressed) ?? other ?? <Other />}
    </div>
  );
}

function shapeOf(path: string, pressed: Element | null): ReactNode {
  if (path === "/") return <Home />;
  if (path === "/privacy") return <Privacy />;
  if (path === "/report") return <Mid head={<ReportHead />} tone="green" height="450px" />;
  if (path === "/find") return <Mid head={<FindHead />} tone="butter" height="435px" />;
  if (path === "/my-reports") return <MyReports />;
  if (/^\/my-reports\/[^/]+\/edit$/.test(path)) return <EditReport refNo={path.split("/")[2]} />;
  if (path.startsWith("/my-reports/")) return <OneReport />;
  if (path.startsWith("/items/")) return <ItemShape pressed={pressed} />;
  if (path === "/login") return <LoginShape title="Log in" why={loginReason(new URLSearchParams(location.search).get("next"))} />;
  return null;
}

export const Block = ({ height, width, className }: { height: string; width?: string; className?: string }) => (
  <Skeleton shape="block" height={height} width={width} className={className} />
);
const Lines = ({ count = 2 }: { count?: number }) => (
  <div className="sk-lines">
    <Skeleton count={count} />
  </div>
);

const Other = () => (
  <div className="wrap mid">
    <Block height="3rem" width="min(20rem,80%)" className="my-6" />
    <Block height="50vh" />
  </div>
);

function Home() {
  return (
    <>
      <Hero query={{ q: "", category: null, page: 1 }} onSearch={() => {}} />
      <section className="cabinet" id="list">
        <CategoryNav chosen={null} href={(category) => `/?category=${category ?? "all"}`} />
        <GreyList />
      </section>
    </>
  );
}

function Privacy() {
  return (
    <div className="wrap mid privacy">
      <ItemsBack />
      <h1>Privacy</h1>
      {[2, 5, 4].map((count) => (
        <Lines key={count} count={count} />
      ))}
    </div>
  );
}

function Mid({ head, tone, height }: { head: ReactNode; tone: "green" | "butter"; height: string }) {
  return (
    <div className="wrap mid">
      {head}
      <Coloured tone={tone} height={height} />
    </div>
  );
}

export const Coloured = ({ tone, height }: { tone: "green" | "butter"; height: string }) => (
  <div className={`panel ${tone}`} style={{ minHeight: height }} aria-hidden="true">
    <Skeleton className="mt-2 mb-4" width="12rem" />
    <Block height="52px" />
    <Block height="150px" className="mt-6" />
  </div>
);

export const MyReportsRows = () => (
  <div className="shape-rows mr-part">
    <Skeleton shape="block" width="14rem" className="mb-[17px] h-[31px] min-[700px]:h-[37px]" />
    <Skeleton shape="block" count={3} className="mb-3 h-[158px] min-[700px]:h-[112px]" />
  </div>
);

function MyReports() {
  return (
    <div className="wrap mid">
      <MyReportsHead />
      <MyReportsRows />
    </div>
  );
}

function OneReport() {
  return (
    <div className="wrap mid">
      <ReportsBack />
      <div className="rep-h">
        <Block height="3rem" width="min(20rem,80%)" />
        <Skeleton shape="block" height="1.5rem" width="min(16rem,60%)" className="mt-3" />
      </div>
      <Block height="72px" width="min(640px,100%)" className="mb-6" />
      <Block height="190px" className="mb-3.5" />
      <Block height="380px" />
    </div>
  );
}

function EditReport({ refNo }: { refNo: string }) {
  return (
    <div className="wrap mid">
      <ReportBack refNo={refNo} />
      <div className="rep-h">
        <h1>Edit your report</h1>
        <Skeleton shape="block" height="1.5rem" width="min(16rem,60%)" className="mt-3" />
      </div>
      <Block height="900px" />
    </div>
  );
}

export function LoginShape({ title, why }: { title: string; why?: LoginReason | null }) {
  return (
    <LoginCardFrame title={title} why={why}>
      <Block height="5.5rem" />
      <Block height="4.5rem" className="mt-5" />
      <Block height="48px" className="mt-5" />
    </LoginCardFrame>
  );
}
