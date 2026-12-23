import { isValidUuid } from "../../dates";
import { mapDbError } from "../../errors";
import type { RpcClientLike, SimpleActionResult } from "../../items/[id]/logic";

const answerOf = (error: Parameters<typeof mapDbError>[0], message: string): SimpleActionResult =>
  error ? { ok: false, error: mapDbError(error) } : { ok: true, message };

/** This stored item is the thing from this lost report. The database tells the owner. */
export async function markFoundLogic(
  client: RpcClientLike,
  input: { reportId: string; itemId: string }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.reportId)) return answerOf({ message: "report_not_found" }, "");
  if (!isValidUuid(input.itemId)) return answerOf({ message: "item_not_found" }, "");
  const { error } = await client.rpc("mark_lost_found", { report: input.reportId, item: input.itemId });
  return answerOf(error, "Saved. The owner sees a notice to come to the office.");
}

export async function unmarkFoundLogic(client: RpcClientLike, reportId: string): Promise<SimpleActionResult> {
  if (!isValidUuid(reportId)) return answerOf({ message: "report_not_found" }, "");
  const { error } = await client.rpc("unmark_lost_found", { report: reportId });
  return answerOf(error, "Undone. The lost report is open again, and the notice is gone.");
}
