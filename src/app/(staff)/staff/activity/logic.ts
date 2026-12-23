import type { DeleteResult } from "../delete-logic";
import { extractDbErrorCode, mapDbError, type SupabaseErrorLike } from "../errors";
import type { RpcClientLike } from "../items/[id]/logic";

/** The number of a line, or null for anything else. */
const lineNumber = (raw: unknown): number | null => (typeof raw === "string" && /^\d{1,15}$/.test(raw) ? Number(raw) : null);

const refused = (error: SupabaseErrorLike): DeleteResult => ({ ok: false, error: mapDbError(error) });

/** A move, a category, a change of details or a photo decision goes back. The database checks that nothing newer happened. */
export async function undoChangeLogic(client: RpcClientLike, rawEntry: unknown): Promise<DeleteResult> {
  const entry = lineNumber(rawEntry);
  if (entry === null) return refused({ message: "entry_not_found" });
  const { error } = await client.rpc("undo_change", { entry });
  if (!error) return { ok: true, message: "The change is undone." };
  if (extractDbErrorCode(error) === "slot_taken") {
    return { ok: false, error: "The old slot has another item now, so the move cannot be undone. Move it on the page of the item." };
  }
  return refused(error);
}

/** The line leaves History for everybody. `photo`: it keeps the photo of a deleted thing, which goes with it. */
export async function hideHistoryLogic(
  client: RpcClientLike,
  input: { entry: unknown; photo: boolean },
  deps: { eraseQueuedPhotos: () => Promise<boolean> }
): Promise<DeleteResult> {
  const entry = lineNumber(input.entry);
  if (entry === null) return refused({ message: "entry_not_found" });
  const { error } = await client.rpc("hide_history", { entry });
  if (error) return refused(error);
  const erased = await deps.eraseQueuedPhotos();
  if (!input.photo) return { ok: true, message: "The line is deleted." };
  return {
    ok: true,
    message: erased
      ? "The line is deleted, and the photo is erased."
      : "The line is deleted. The photo could not be erased from storage yet. The next deletion tries again.",
  };
}
