import type { ReactNode } from "react";
import "./staff.css";

/** Title and content of every staff page. The menu around it is in layout.tsx. */
export function StaffPage({
  title,
  intro,
  action,
  header,
  children,
}: {
  title?: string;
  intro?: string;
  /** A button beside the title. */
  action?: ReactNode;
  /** In place of the title and the intro. */
  header?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      {header ?? (
        <div className={action ? "title with-act" : "title"}>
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
