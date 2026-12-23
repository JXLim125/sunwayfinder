"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { restoreLogic, type DeleteResult } from "../delete-logic";
import { eraseQueuedPhotos } from "../erase-photos";
import { checkPhotoAction } from "../items/[id]/actions";
import { hideHistoryLogic, undoChangeLogic } from "./logic";

function showAgain() {
  revalidatePath("/staff", "layout");
  revalidatePath("/");
}

/** Security and admin: an item or a lost report comes back as it was. */
export async function restoreAction(formData: FormData): Promise<DeleteResult> {
  await requireStaff();
  const result = await restoreLogic(await createClient(), { kind: formData.get("kind"), id: formData.get("id") });
  if (result.ok) showAgain();
  return result;
}

export async function undoChangeAction(formData: FormData): Promise<DeleteResult> {
  await requireStaff();
  const result = await undoChangeLogic(await createClient(), formData.get("entry"));
  if (result.ok) {
    // As after a new category: the item can lose its covered copy, and a photo that waits is looked at.
    await eraseQueuedPhotos();
    const itemId = formData.get("itemId");
    if (typeof itemId === "string") {
      await checkPhotoAction(itemId).catch((problem) => console.error("Could not check the photo after an undo", problem));
    }
  }
  showAgain();
  return result;
}

export async function hideHistoryAction(formData: FormData): Promise<DeleteResult> {
  await requireStaff();
  const result = await hideHistoryLogic(
    await createClient(),
    { entry: formData.get("entry"), photo: formData.get("photo") === "1" },
    { eraseQueuedPhotos }
  );
  if (result.ok) revalidatePath("/staff", "layout");
  return result;
}
