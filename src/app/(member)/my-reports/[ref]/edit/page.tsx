import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ReportBack } from "@/components/page-heads";
import { valuesOf } from "@/components/report-fields/draft";
import { todayInKualaLumpur } from "@/components/report-fields/rules";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { canChange, loadReports } from "../../my-reports-data";
import { EditForm } from "./edit-form";

export const metadata: Metadata = { title: "Edit report | SunwayFinder" };

export default async function EditReportPage({ params }: { params: Promise<{ ref: string }> }) {
  await requireMember();
  const { ref } = await params;
  const reports = await loadReports(await createClient());
  if (!reports) throw new Error("Could not load the report"); // error.tsx offers to try again
  const report = reports.find(({ refNo }) => refNo === ref);
  if (!report) notFound();
  if (!canChange(report)) redirect(`/my-reports/${ref}`); // it says why
  const { kind, id, refNo, title, photo } = report;

  return (
    <div className="wrap mid">
      <ReportBack refNo={refNo} />
      <div className={`rep-h ${kind}`}>
        <h1>Edit your report</h1>
        <p className="row">
          <span className="kind">{kind === "found" ? "Found" : "Lost"}</span>
          <span className="ref">{refNo}</span>
          <span>{title}</span>
        </p>
      </div>
      <EditForm today={todayInKualaLumpur()} report={{ kind, id, refNo, title, photo, values: valuesOf(report) }} />
    </div>
  );
}
