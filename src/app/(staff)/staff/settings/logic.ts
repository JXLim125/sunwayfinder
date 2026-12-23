import { extractDbErrorCode, mapDbError, type SupabaseErrorLike } from "../errors";

export type ShelfSizeActionResult =
  | { ok: true; message: string; size: number }
  | { ok: false; error: string };

/** Matches private.slot_label(n) in 0001_init.sql: 1 -> A-01, 10 -> A-10, 11 -> B-01. */
export function slotLabelOf(n: number): string {
  const row = String.fromCharCode(65 + Math.floor((n - 1) / 10));
  const col = String(((n - 1) % 10) + 1).padStart(2, "0");
  return `${row}-${col}`;
}

export async function setShelfSizeLogic(
  client: {
    rpc(
      fn: string,
      args?: Record<string, unknown>
    ): PromiseLike<{ error: SupabaseErrorLike | null }>;
  },
  rawSize: string,
  readBlockingSlots: (size: number) => Promise<string[]>
): Promise<ShelfSizeActionResult> {
  const trimmed = rawSize.trim();
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: mapDbError({ message: "bad_size" }) };
  }
  const size = Number.parseInt(trimmed, 10);
  if (size < 1 || size > 200) {
    return { ok: false, error: mapDbError({ message: "bad_size" }) };
  }

  const { error } = await client.rpc("set_shelf_size", { n: size });
  if (error) {
    if (extractDbErrorCode(error) === "slot_in_use") {
      const slots = await readBlockingSlots(size).catch(() => []);
      if (slots.length === 1) {
        return {
          ok: false,
          error: `Cannot reduce the shelf size because slot ${slots[0]} is still in use. Move that item to a box first.`,
        };
      }
      if (slots.length > 1) {
        return {
          ok: false,
          error: `Cannot reduce the shelf size because these slots are still in use: ${slots.join(", ")}. Move those items to a box first.`,
        };
      }
    }
    return { ok: false, error: mapDbError(error) };
  }

  return {
    ok: true,
    size,
    message: `Shelf size updated to ${size} ${size === 1 ? "slot" : "slots"}.`,
  };
}
