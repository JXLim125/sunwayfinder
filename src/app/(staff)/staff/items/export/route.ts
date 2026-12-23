import { todayInKualaLumpur } from "@/components/report-fields/rules";
import { requireAdmin } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { itemsCsv, type CsvItem } from "../../csv";
import { readAll, rowsOrThrow } from "../../queries";

type ItemRow = Omit<CsvItem, "place" | "cash" | "returned_at"> & { id: string; slot_id: number | null; box_id: number | null };

/** All items that are not deleted, as a CSV file. Only for an admin, and each download is written in Activity. */
export async function GET() {
  const admin = await requireAdmin();
  const supabase = await createClient();
  const [items, cash, claims, locationAnswer] = await Promise.all([
    readAll<ItemRow>((from, to) =>
      supabase
        .from("items")
        .select(
          "id, ref_no, category, item_name, colours, brand, description, found_place, found_on, status, slot_id, box_id, received_at, created_at"
        )
        .is("deleted_at", null)
        .order("created_at")
        .order("id")
        .range(from, to)
    ),
    // Newest last, so that the newest amount of each item stays in the map.
    readAll<{ item_id: string; amount: number | string }>((from, to) =>
      supabase.from("cash_records").select("item_id, amount").order("recorded_at").order("id").range(from, to)
    ),
    readAll<{ item_id: string; claimed_at: string }>((from, to) =>
      supabase.from("claims").select("item_id, claimed_at").order("id").range(from, to)
    ),
    supabase.from("locations").select("id, label"),
  ]);
  const cashById = new Map(cash.map((row) => [row.item_id, Number(row.amount)]));
  const claimedAt = new Map(claims.map((row) => [row.item_id, row.claimed_at]));
  const label = new Map(rowsOrThrow<{ id: number; label: string }>(locationAnswer).map((row) => [row.id, row.label]));

  // The database has no function for this entry, so the server writes it itself, after the check above.
  const { error } = await adminClient()
    .from("activity_log")
    .insert({ actor_id: admin.id, action: "download_items", detail: `${items.length} ${items.length === 1 ? "item" : "items"}` });
  if (error) {
    console.error("Could not write the download in Activity", error.message);
    return new Response("The list could not be made. Please try again.", { status: 500 });
  }

  const csv = itemsCsv(
    items.map((item) => ({
      ...item,
      place: label.get(item.slot_id ?? item.box_id ?? 0) ?? "",
      cash: cashById.get(item.id) ?? null,
      returned_at: claimedAt.get(item.id) ?? null,
    }))
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="sunwayfinder-items-${todayInKualaLumpur()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
