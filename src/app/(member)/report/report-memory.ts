import type { ReportDraft } from "@/components/report-fields";
import { tabMemory } from "@/lib/tab-memory";

// A half-filled report on /report, kept in memory for this tab and this person when they open another page and come back.
// Gone after a reload, at log out, and when the report is sent.
const draft = tabMemory<ReportDraft>(() => (writer = null));

/** The form that may write. An AI answer for an older form, or one from before a log out or a send, comes too late. */
let writer: object | null = null;

export const openReportDraft = (form: object) => void (writer = form);
export const readReportDraft = draft.read;
export const forgetReportDraft = draft.forget;

export function keepReportDraft(form: object, userId: string, next: ReportDraft) {
  if (form === writer) draft.keep(userId, next);
}
