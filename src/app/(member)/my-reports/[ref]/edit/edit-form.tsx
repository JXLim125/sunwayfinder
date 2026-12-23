"use client";

import { say } from "@/app/logout/logout-note";
import { ReportForm } from "@/components/report-fields";
import type { ReportValues } from "@/components/report-fields/draft";
import { useLeave } from "../../../leave";
import { editReportAction } from "../../actions";
import type { MyReport } from "../../my-reports-data";

type Report = Pick<MyReport, "kind" | "id" | "refNo" | "title" | "photo"> & { values: ReportValues };

export function EditForm({ today, report }: { today: string; report: Report }) {
  const { kind, id, title, photo, values } = report;
  const back = `/my-reports/${report.refNo}`;
  const leaveTo = useLeave();
  return (
    <ReportForm
      today={today}
      kind={kind}
      edit={{ values, photo, title, back }}
      fill={async () => ({ ok: false, error: "" })}
      submit={(formData) => editReportAction(kind, id, formData)}
      onSaved={() => {
        say("Saved", "success");
        leaveTo(kind === "lost" ? `${back}?changed` : back);
      }}
    />
  );
}
