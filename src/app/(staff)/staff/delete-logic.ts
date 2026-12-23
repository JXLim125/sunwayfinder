import { isValidUuid } from "./dates";
import { extractDbErrorCode, mapDbError } from "./errors";
import type { RpcClientLike } from "./items/[id]/logic";

export type DeleteResult = { ok: true; message: string } | { ok: false; error: string };

/** The photo of a person who collected the item. The photo of the item or report itself is kept for staff (0018). */
interface DeletedRow {
  claim_photo_path?: string | null;
}

export async function deleteRecordsLogic(
  client: RpcClientLike,
  input: { kind: "items" | "lost"; ids: unknown[]; reason: unknown },
  deps: { eraseQueuedPhotos: () => Promise<boolean> }
): Promise<DeleteResult> {
  const ids = [...new Set(input.ids)];
  if (ids.length === 0 || ids.length > 50 || !ids.every((id) => typeof id === "string" && isValidUuid(id))) {
    return { ok: false, error: "Choose 1 to 50 entries to delete." };
  }
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length < 1 || reason.length > 200) {
    return { ok: false, error: mapDbError({ message: "bad_reason" }) };
  }

  const { data, error } = await (input.kind === "items"
    ? client.rpc("delete_items", { items: ids, reason })
    : client.rpc("delete_lost_reports", { reports: ids, reason }));
  if (error) {
    const code = extractDbErrorCode(error);
    if (code === "item_not_found" || code === "report_not_found") {
      return {
        ok: false,
        error: "Nothing was deleted, because one of these is already gone. Close this and check the list.",
      };
    }
    return { ok: false, error: mapDbError(error) };
  }

  const erased = await deps.eraseQueuedPhotos();
  const claimPhotos = ((data ?? []) as DeletedRow[]).filter((row) => row.claim_photo_path).length;
  const noun = input.kind === "items" ? "item" : "lost report";
  const done = `${ids.length} ${noun}${ids.length === 1 ? "" : "s"} deleted.`;
  if (claimPhotos === 0) return { ok: true, message: done };
  const photos = `The claim photo${claimPhotos === 1 ? "" : "s"}`;
  return {
    ok: true,
    message: erased
      ? `${done} ${photos} ${claimPhotos === 1 ? "is" : "are"} erased.`
      : `${done} ${photos} could not be erased from storage yet. The next deletion tries again.`,
  };
}

/** Security and admin. What staff deleted comes back as it was, with its photo if that was kept. */
export async function restoreLogic(
  client: RpcClientLike,
  input: { kind: unknown; id: unknown }
): Promise<DeleteResult> {
  if ((input.kind !== "found" && input.kind !== "lost") || typeof input.id !== "string" || !isValidUuid(input.id)) {
    return { ok: false, error: "Choose one entry of the list to restore." };
  }
  const { data, error } = await client.rpc("restore_deleted", { kind: input.kind, id: input.id });
  if (error) return { ok: false, error: mapDbError(error) };
  const row = (Array.isArray(data) ? data[0] : data) as { ref_no: string; place: string | null } | null;
  const place = row?.place ? ` Put it in ${row.place}.` : "";
  return { ok: true, message: `${row?.ref_no ?? "It"} is back.${place}` };
}
