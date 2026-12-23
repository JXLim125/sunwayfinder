"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteRecordsLogic, type DeleteResult } from "./delete-logic";
import { eraseQueuedPhotos } from "./erase-photos";

export async function deleteItemsAction(formData: FormData): Promise<DeleteResult> {
  await requireStaff();
  return deleteChosen("items", formData);
}

export async function deleteLostReportsAction(formData: FormData): Promise<DeleteResult> {
  await requireStaff();
  return deleteChosen("lost", formData);
}

async function deleteChosen(kind: "items" | "lost", formData: FormData): Promise<DeleteResult> {
  const result = await deleteRecordsLogic(
    await createClient(),
    { kind, ids: formData.getAll("ids"), reason: formData.get("reason") },
    { eraseQueuedPhotos }
  );
  // Only lists (All items, Lost reports) pass revalidate=1: revalidating from the item page would turn it into
  // "Page not found" before staff read "1 item deleted.".
  if (result.ok && formData.get("revalidate") === "1") {
    revalidatePath("/staff", "layout");
    revalidatePath("/");
  }
  return result;
}
