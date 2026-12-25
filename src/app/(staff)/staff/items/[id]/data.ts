import type { SupabaseClient } from "@supabase/supabase-js";
import { itemTitle } from "@/lib/item-title";
import { findOldestShelfItem, rowsOrThrow, sortLocationsByLabel } from "../../queries";
import type { Person, ShelfSnapshot } from "./logic";

export async function loadShelfSnapshot(
  supabase: SupabaseClient
): Promise<ShelfSnapshot> {
  const [slotAnswer, occupiedAnswer] = await Promise.all([
    supabase
      .from("locations")
      .select("id, label")
      .eq("kind", "shelf")
      .eq("active", true),
    supabase
      .from("items")
      .select("id, ref_no, category, item_name, colours, slot_id, received_at")
      .eq("status", "stored")
      .not("slot_id", "is", null),
  ]);

  const activeSlots = sortLocationsByLabel(
    rowsOrThrow<{ id: number; label: string }>(slotAnswer)
  );
  const slotLabelById = new Map(activeSlots.map((s) => [s.id, s.label]));

  const occupied = rowsOrThrow<{
    id: string;
    ref_no: string;
    category: string;
    item_name: string | null;
    colours: string[] | null;
    slot_id: number;
    received_at: string;
  }>(occupiedAnswer);

  const occupiedSlotIds = new Set(occupied.map((item) => item.slot_id));
  const freeSlots = activeSlots.filter((slot) => !occupiedSlotIds.has(slot.id));

  const oldest = findOldestShelfItem(
    occupied
      .filter((item) => item.slot_id !== null && item.received_at !== null)
      .map((item) => ({
        id: item.id,
        ref_no: item.ref_no,
        title: itemTitle({ category: item.category, itemName: item.item_name, colours: item.colours }),
        slot_id: item.slot_id,
        slot_label: slotLabelById.get(item.slot_id) ?? `Slot #${item.slot_id}`,
        received_at: item.received_at,
      }))
  );

  return {
    freeSlots,
    oldestItem: oldest
      ? {
          id: oldest.id,
          ref_no: oldest.ref_no,
          title: oldest.title,
          slot_id: oldest.slot_id,
          slot_label: oldest.slot_label,
          received_at: oldest.received_at,
        }
      : null,
  };
}

/** `user_id` is null for a visitor, and then both guest fields are there. */
export interface RequestRow {
  id: string;
  user_id: string | null;
  guest_name: string | null;
  guest_phone: string | null;
  proof: string;
  created_at: string;
}

interface KeptRow {
  request: RequestRow | null;
  report: { id: string; ref_no: string; reporter_id: string } | null;
}

/** Why the item waits for one person: a request that staff said yes to, or a lost report that it was found for. */
export async function readKept(supabase: SupabaseClient, itemId: string): Promise<KeptRow | null> {
  const [requests, reports] = await Promise.all([
    supabase.from("owner_requests").select("id, user_id, guest_name, guest_phone, proof, created_at").eq("item_id", itemId).eq("status", "ready"),
    supabase
      .from("lost_reports")
      .select("id, ref_no, reporter_id")
      .eq("found_item_id", itemId)
      .eq("status", "open")
      .is("deleted_at", null),
  ]);
  const request = rowsOrThrow<NonNullable<KeptRow["request"]>>(requests)[0] ?? null;
  const report = rowsOrThrow<NonNullable<KeptRow["report"]>>(reports)[0] ?? null;
  return request || report ? { request, report } : null;
}

/** The person of a request without a login, or null. */
export const visitorOf = ({ guest_name, guest_phone }: RequestRow): Person | null =>
  guest_name && guest_phone ? { name: guest_name, loginId: "", phone: guest_phone } : null;

export async function readKeptFor(supabase: SupabaseClient, itemId: string): Promise<Person | null> {
  const kept = await readKept(supabase, itemId);
  if (!kept) return null;
  const visitor = kept.request && visitorOf(kept.request);
  if (visitor) return visitor;
  const { data, error } = await supabase
    .from("profiles")
    .select("full_name, login_id")
    .eq("id", kept.request?.user_id ?? kept.report?.reporter_id)
    .maybeSingle();
  if (error || !data) throw new Error("Could not read who the item is kept for", { cause: error });
  return { name: data.full_name, loginId: data.login_id };
}
