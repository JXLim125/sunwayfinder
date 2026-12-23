import type { RefusedReport } from "@/components/report-fields/rules";
import type { SavedReport } from "@/components/report-fields/server";
import { DB_ERROR_MESSAGES } from "../errors";
import { looksLikeMoney, needsCash } from "../items/[id]/item-rules";
import { receiveItemLogic, type RpcClientLike, type ShelfSnapshot } from "../items/[id]/logic";

export type HandedIn = SavedReport & {
  /** The slot it is in, or null when the report is saved and the item is not received. */
  slot: string | null;
  /** Why it is not received. */
  problem: string | null;
};

/** Makes the report of an item that somebody brings to the desk, and receives it at once. */
export async function handInLogic(
  client: RpcClientLike,
  form: FormData,
  deps: { create: () => Promise<SavedReport | RefusedReport>; loadShelfState: () => Promise<ShelfSnapshot> }
): Promise<HandedIn | RefusedReport> {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const mustCount = needsCash({ category: text("category"), isCash: looksLikeMoney(text("item_name")) });
  const cash = mustCount ? text("cash") : "";
  // First, because a report that is made cannot be taken back by a wrong field here.
  const fieldErrors: Record<string, string> = {};
  if (mustCount && !/^\d{1,8}(\.\d{1,2})?$/.test(cash)) {
    fieldErrors.cash = cash === "" ? DB_ERROR_MESSAGES.cash_required : DB_ERROR_MESSAGES.bad_amount;
  }
  if (!/^\d+$/.test(text("slot"))) fieldErrors.slot = DB_ERROR_MESSAGES.slot_required;
  if (Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };

  const saved = await deps.create();
  if (!saved.ok) return saved;
  const received = await receiveItemLogic(client, {
    itemId: saved.id,
    cashRaw: cash,
    slotRaw: text("slot"),
    evictToBoxRaw: text("evictToBox"),
    loadShelfState: deps.loadShelfState,
  });
  return received.ok
    ? { ...saved, slot: received.slotLabel, problem: null }
    : { ...saved, slot: null, problem: received.error };
}
