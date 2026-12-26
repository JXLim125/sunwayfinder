import type { ReactNode } from "react";
import { Icon } from "./icon";
import Link from "./link";
import type { LoginReason } from "@/app/login/login-reason";
import { Button } from "./ui/button";

// The top of the pages, used by the page and by its grey shape (shapes.tsx), so that nothing moves between the two.

function Headed({ title, lead, art, alt }: { title: ReactNode; lead: string; art: string; alt: string }) {
  return (
    <div className="headed">
      <div>
        <h1>{title}</h1>
        <p className="lead">{lead}</p>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="over" src={`/art/${art}.svg`} alt={alt} width={340} height={226} />
    </div>
  );
}

export const ReportHead = () => (
  <Headed
    title={
      <>
        Report a lost or <em>found</em> item
      </>
    }
    lead="Type a short sentence or add a photo to fill in the form, or enter the details yourself."
    art="student-hijab"
    alt="A student looks over the top of the form"
  />
);

export const FindHead = () => (
  <Headed
    title={
      <>
        Find my item by <em>photo</em>
      </>
    }
    lead="Upload a photo of your lost item to see up to 3 possible matches held at the security office."
    art="student-straight"
    alt="A student leans on the top of the form and looks down"
  />
);

export const MyReportsHead = () => (
  <div className="title row between">
    <div>
      <h1>My reports</h1>
      <p className="lead">What you reported, and the items you asked for.</p>
    </div>
    <Button href="/report">New report</Button>
  </div>
);

/** For the grey shape: the real one goes back in the history (back-to-list.tsx). */
export const ReportsBack = () => (
  <Link href="/my-reports" className="back">
    <Icon name="back" size={20} />
    My reports
  </Link>
);

export const ReportBack = ({ refNo }: { refNo: string }) => (
  <Link href={`/my-reports/${refNo}`} className="back">
    <Icon name="back" size={20} />
    Report {refNo}
  </Link>
);

/** Only the look: the real one goes back in the history (back-to-list.tsx). */
export const ItemsBack = () => (
  <span className="back">
    <Icon name="back" size={20} />
    Back to the list
  </span>
);

interface LoginCardFrameProps {
  title: string;
  /** Why the person has to log in, and the way back. */
  why?: LoginReason | null;
  after?: ReactNode;
  children: ReactNode;
}

export function LoginCardFrame({ title, why, after, children }: LoginCardFrameProps) {
  return (
    <div className="wrap narrow">
      {why?.back && (
        <Link href={why.back.href} className="back">
          <Icon name="back" size={20} />
          {why.back.label}
        </Link>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="over" src="/art/student-curly.svg" alt="A student looks over the top of the login form" width={340} height={226} />
      <div className="sheet">
        <h1>{title}</h1>
        {why && <p className="mut -mt-2 mb-5">{why.reason}</p>}
        {children}
      </div>
      {after}
    </div>
  );
}
