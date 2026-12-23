"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { eraseQueuedPhotos } from "@/app/(staff)/staff/erase-photos";
import { mapDbReportError, type RefusedReport, type ReportKind } from "@/components/report-fields/rules";
import type { ChangedReport } from "@/components/report-fields/server";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { isUuid } from "../member-helpers";
import { canChange, loadReports } from "./my-reports-data";

// The database functions check the owner themselves, and give the same answer for a report of somebody else and for
// one that is not there.

/** Without `error` it worked. */
export type ActionAnswer = { error?: string };

const ERRORS: Partial<Record<string, string>> = {
  already_received: "Security has it already, so this report cannot be withdrawn.",
  report_closed: "This report is closed, so it cannot be withdrawn.",
  report_not_found: "This report is not there any more.",
  not_removed: "Only a report that security removed can be hidden.",
  request_closed: "Security has answered in the meantime. Load the page again to see the answer.",
  request_not_found: "This request is not there any more.",
};

async function change(name: string, args: Record<string, string>): Promise<ActionAnswer> {
  if (!isUuid(args.id) || ("kind" in args && args.kind !== "lost" && args.kind !== "found")) {
    return { error: "This is not there any more." };
  }
  const db = await createClient();
  const { error } = await db.rpc(name, args);
  return error ? { error: ERRORS[error.message] ?? "That did not work. Please try again." } : {};
}

// The page goes on by itself (leave.ts). After a redirect from here the old page would stand there until the next one
// is loaded.
export async function withdrawReportAction(kind: ReportKind, id: string): Promise<ActionAnswer> {
  await requireMember();
  const answer = await change("withdraw_report", { kind, id });
  if (answer.error) return answer;
  // The database put the photos in the list of files to erase. What fails now is tried again the next time.
  after(() => eraseQueuedPhotos());
  revalidatePath("/my-reports");
  return {};
}

/** Only for a report that security removed. */
export async function hideReportAction(kind: ReportKind, id: string): Promise<ActionAnswer> {
  await requireMember();
  const answer = await change("hide_report", { kind, id });
  if (!answer.error) revalidatePath("/my-reports");
  return answer;
}

/** All fields of the form. Without a new photo the old one stays. */
export async function editReportAction(kind: ReportKind, id: string, formData: FormData): Promise<ChangedReport | RefusedReport> {
  await requireMember();
  const no = (code?: string): RefusedReport => ({ ok: false, formError: mapDbReportError(code).message, fieldErrors: {} });
  const db = await createClient();
  // Before the photo is saved. The database checks the same again.
  const reports = await loadReports(db);
  if (!reports) return no();
  const report = reports.find((own) => own.id === id && own.kind === kind);
  if (!report) return no("report_not_found");
  if (!canChange(report)) return no(report.state === "stored" ? "already_received" : "report_closed");

  const { editReport } = await import("@/components/report-fields/server"); // with sharp, which no page needs
  const result = await editReport(formData, db, { kind, id });
  if (!result.ok) return result;
  // Also after other words, which may say that it is money. It does nothing when the covered copy is still right.
  if (kind === "found") {
    const { blurItemPhoto, checkItemPhoto } = await import("@/lib/photo-check");
    await blurItemPhoto(id); // so that the item has a photo at once
    after(() => checkItemPhoto(id));
  }
  revalidatePath("/my-reports");
  return result;
}

export async function cancelRequestAction(id: string): Promise<ActionAnswer> {
  await requireMember();
  const answer = await change("cancel_request", { id });
  revalidatePath("/my-reports");
  return answer;
}

/** `ids`: the notices that the page showed. One that came in the meantime stays new. */
export async function readNoticesAction(ids: string[]): Promise<void> {
  await requireMember();
  const shown = Array.isArray(ids) ? ids.filter(isUuid).slice(0, 50) : [];
  if (shown.length === 0) return;
  const db = await createClient();
  const { error } = await db.rpc("read_notices", { ids: shown });
  if (error) console.error("Could not mark the notices", error.message);
}
