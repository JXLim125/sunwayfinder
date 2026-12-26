import type { ReactNode } from "react";
import "./staff.css";

/** Title and content of every staff page. The menu around it is in layout.tsx. */
export function StaffPage({
  title,
  intro,
  action,
  back,
  header,
  children,
}: {
  title?: string;
  intro?: string;
  /** A button beside the title. */
  action?: ReactNode;
  /** A back link above the title. */
  back?: ReactNode;
  /** In place of the title and the intro. */
  header?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {header ?? (
        <div className={["title", action && "with-act", back && "it"].filter(Boolean).join(" ")}>
          {back}
          <div>
            <h1>{title}</h1>
            {intro && <p>{intro}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="arrive">{children}</div>
    </>
  );
}
