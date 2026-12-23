import type { ReactNode } from "react";
import { OrderLinks } from "@/app/(staff)/staff/order-links";
import { CategoryNav } from "./category-nav";
import { Block, Coloured, LoginShape, PublicShape } from "./public-shapes";
import { StaffBack } from "./staff-back";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

// The shapes of all pages: the public and student ones of public-shapes.tsx, and the staff area. Only staff load it.

export function Shape({ path, pressed }: { path: string; pressed: Element | null }) {
  const other = path === "/login/staff" ? <LoginShape title="Staff log in" /> : <StaffShape path={path} />;
  return <PublicShape path={path} pressed={pressed} other={other} />;
}

const order = (path: string, byReport = false, defaultLatest = false) => (
  <OrderLinks
    latest={defaultLatest}
    byReport={byReport}
    href={(latest) =>
      defaultLatest ? `${path}?order=${latest ? "latest" : "earliest"}` : latest ? `${path}?order=latest` : path
    }
  />
);

// Without an intro its text has a number in it, and there is a grey line.
const STAFF: Record<string, { title: string; intro?: string; action?: ReactNode; body: ReactNode }> = {
  "/staff": {
    title: "To do",
    action: (
      <Button href="/staff/report" variant="secondary">
        Hand in
      </Button>
    ),
    body: (
      <div className="jobs">
        <Block height="330px" className="job first" />
        <Block height="260px" className="job" />
        <Block height="260px" className="job" />
      </div>
    ),
  },
  "/staff/shelf": {
    title: "Shelf",
    body: (
      <>
        <section className="panel cab">
          {[1, 2, 3, 4].map((shelf) => (
            <div key={shelf} className="shelf">
              <Skeleton shape="block" className="slot" count={10} />
            </div>
          ))}
        </section>
        <Block height="60px" />
      </>
    ),
  },
  "/staff/items": { title: "All items", action: order("/staff/items", true), body: <StaffList tools="h-[130px] min-[700px]:h-[74px]" chips /> },
  "/staff/lost": { title: "Lost reports", action: order("/staff/lost", true), body: <StaffList tools="h-[160px] min-[700px]:h-[74px]" /> },
  "/staff/report": {
    title: "Hand in",
    intro: "For an item that somebody brings without a report. It is received at once.",
    body: (
      <div className="deskform">
        <Coloured tone="green" height="450px" />
      </div>
    ),
  },
  "/staff/settings": {
    title: "Settings",
    intro: "Only admins can change these.",
    body: (
      <>
        <div className="panel min-h-[237px] min-[700px]:min-h-[189px]">
          <Skeleton className="mt-1.5" width="8rem" />
        </div>
        <div className="panel min-h-[199px] min-[700px]:min-h-[183px]">
          <Skeleton className="mt-1.5" width="8rem" />
        </div>
      </>
    ),
  },
  "/staff/activity": { title: "History", intro: "What staff did, and when. What was deleted is here too.", action: order("/staff/activity", false, true), body: <HistoryRows /> },
};

function StaffList({ tools, chips = false }: { tools?: string; chips?: boolean }) {
  return (
    <>
      {tools && <Skeleton shape="block" className={`mb-3.5 ${tools}`} />}
      {chips && <CategoryNav chosen={null} href={(category) => `/staff/items${category ? `?category=${category}` : ""}`} />}
      <section className="panel">
        <Skeleton shape="row" count={8} />
      </section>
    </>
  );
}

/** A photo, the lines beside it, the day and the buttons, as large as in history-list.tsx. */
function HistoryRows() {
  return (
    <section className="panel">
      <ul className="history">
        {[1, 2, 3, 4, 5].map((row) => (
          <li key={row}>
            <Block height="64px" width="64px" />
            <div>
              <Skeleton width="min(14rem,80%)" />
              <Skeleton className="mt-2.5" count={3} />
            </div>
            <Skeleton className="when" width="6rem" />
            <Block height="44px" className="acts" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The part of a staff page beside the menu. */
export function StaffShape({ path }: { path: string }) {
  const page = STAFF[path];
  if (page) {
    return (
      <>
        <div className={page.action ? "title with-act" : "title"}>
          <div>
            <h1>{page.title}</h1>
            <p>{page.intro ?? <i className="sk line my-[5px]" style={{ width: "13.5rem" }} aria-hidden="true" />}</p>
          </div>
          {page.action}
        </div>
        {page.body}
      </>
    );
  }
  return (
    <>
      <div className="title it">
        <StaffBack path={path} />
        <Block height="2.4rem" width="min(20rem,80%)" />
        <Skeleton width="min(16rem,60%)" className="mt-2.5" />
      </div>
      <div className="itg">
        <Block height="300px" className="next" />
        <Block height="420px" className="about" />
      </div>
    </>
  );
}
