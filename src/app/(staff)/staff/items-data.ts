import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { daysSinceReceived } from "./dates";
import { BOX_AFTER_DAYS, OLD_AFTER_DAYS, readAll } from "./queries";

export interface StaffItemRow {
  id: string;
  ref_no: string;
  reporter_id?: string;
  category: string;
  item_name: string | null;
  is_cash: boolean;
  colours: string[] | null;
  brand: string | null;
  description?: string | null;
  found_place: string;
  found_on: string;
  status: "reported" | "stored" | "claimed";
  photo_status: string;
  redacted_path: string | null;
  received_at: string | null;
  created_at: string;
  slot_id: number | null;
  box_id: number | null;
  reporter?: { login_id: string } | { login_id: string }[] | null;
}

/** All items that are not deleted, newest first. Read once for each request: the menu needs them too. */
export const readItems = cache(async (): Promise<StaffItemRow[]> => {
  const supabase = await createClient();
  return readAll<StaffItemRow>((from, to) =>
    supabase
      .from("items")
      .select(
        "id, ref_no, reporter_id, category, item_name, is_cash, colours, brand, description, found_place, found_on, status, photo_status, redacted_path, received_at, created_at, slot_id, box_id, reporter:profiles!reporter_id(login_id)"
      )
      .is("deleted_at", null) // an admin can read deleted rows
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to)
  );
});

export interface OpenRequest {
  id: string;
  item_id: string;
  /** What only the owner knows, as typed. */
  proof: string;
  created_at: string;
  /** Only of a visitor, who has no login. */
  guest_name: string | null;
  guest_phone: string | null;
}

/** "This is mine", and no answer yet. The one that waits longest comes first. */
export const readRequests = cache(async (): Promise<OpenRequest[]> => {
  const supabase = await createClient();
  return readAll<OpenRequest>((from, to) =>
    supabase
      .from("owner_requests")
      .select("id, item_id, proof, created_at, guest_name, guest_phone")
      .eq("status", "open")
      .order("created_at")
      .order("id")
      .range(from, to)
  );
});

export interface Todo {
  asked: { item: StaffItemRow; requests: OpenRequest[] }[];
  reports: StaffItemRow[];
  overdue: StaffItemRow[];
  old: StaffItemRow[];
}

export const isOld = (item: StaffItemRow, now: Date = new Date()) =>
  item.status === "stored" && daysSinceReceived(item.received_at, now) >= OLD_AFTER_DAYS;

/** The work of today. In every list the item that waits longest comes first. */
export function sortTodo(items: StaffItemRow[], requests: OpenRequest[], now: Date = new Date()): Todo {
  const oldest = (rows: StaffItemRow[], date: (row: StaffItemRow) => string | null) =>
    rows.sort((a, b) => Date.parse(date(a) ?? "") - Date.parse(date(b) ?? "") || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const itemById = new Map(items.map((item) => [item.id, item]));
  return {
    asked: [...Map.groupBy(requests, (request) => request.item_id)].flatMap(([id, own]) => {
      const item = itemById.get(id);
      return item ? [{ item, requests: own }] : [];
    }),
    reports: oldest(items.filter((item) => item.status === "reported"), (item) => item.created_at),
    overdue: oldest(
      items.filter(
        (item) => item.slot_id !== null && daysSinceReceived(item.received_at, now) >= BOX_AFTER_DAYS && !isOld(item, now)
      ),
      (item) => item.received_at
    ),
    old: oldest(items.filter((item) => isOld(item, now)), (item) => item.received_at),
  };
}

/** The number on To do in the menu: the total of all jobs. */
export function countTodo(todo: Todo): number {
  return todo.asked.length + todo.reports.length + todo.overdue.length + todo.old.length;
}
