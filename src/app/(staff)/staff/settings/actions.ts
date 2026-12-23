"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { setShelfSizeLogic, slotLabelOf, type ShelfSizeActionResult } from "./logic";

export type { ShelfSizeActionResult };

export async function setShelfSizeAction(
  formData: FormData
): Promise<ShelfSizeActionResult> {
  await requireAdmin();

  const raw = formData.get("size");
  const supabase = await createClient();

  const result = await setShelfSizeLogic(
    supabase,
    typeof raw === "string" ? raw : "",
    async (size) => {
      const cutoff = slotLabelOf(size);
      const [slotAnswer, occupiedAnswer] = await Promise.all([
        supabase.from("locations").select("id, label").eq("kind", "shelf"),
        supabase.from("items").select("slot_id").not("slot_id", "is", null).is("deleted_at", null),
      ]);
      if (slotAnswer.error || occupiedAnswer.error) return [];
      const occupiedIds = new Set(
        (occupiedAnswer.data ?? []).map((row: { slot_id: number }) => row.slot_id)
      );
      return (slotAnswer.data ?? [])
        .filter((slot: { id: number; label: string }) => occupiedIds.has(slot.id) && slot.label > cutoff)
        .map((slot: { label: string }) => slot.label)
        .sort((a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0));
    }
  );

  if (result.ok) {
    revalidatePath("/staff", "layout");
  }
  return result;
}
