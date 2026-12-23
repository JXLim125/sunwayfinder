import type { ReactNode } from "react";
import { Icon } from "../icon";
import { OneLine } from "../one-line";

/** photo: light butter with a camera, for the hint what to photograph. It is not announced. */
export type AlertVariant = "info" | "success" | "error" | "photo";

export interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  className?: string;
  children: ReactNode;
}

export function Alert({
  variant = "info",
  title,
  className = "",
  children,
}: AlertProps) {
  const photo = variant === "photo";
  const role = photo ? undefined : variant === "error" ? "alert" : "status";

  return (
    <div role={role} className={["alert", photo ? "snap" : variant, className].filter(Boolean).join(" ")}>
      <Icon name={photo ? "camera" : variant} size={22} />
      <div>
        {title && <p className="at">{title}</p>}
        <OneLine>{children}</OneLine>
      </div>
    </div>
  );
}
