"use server";

import type { SupabaseClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireStaff } from "@/lib/auth";
import { blurItemPhoto, checkItemPhoto } from "@/lib/photo-check";
import { cleanPhoto } from "@/lib/photos/process";
import { deletePhotos, savePhoto, signedUrl } from "@/lib/photos/store";
import { createClient } from "@/lib/supabase/server";
import { isValidUuid } from "../../dates";
import { mapDbError } from "../../errors";
import { eraseQueuedPhotos } from "../../erase-photos";
import { loadShelfSnapshot, readKeptFor } from "./data";
import { needsCheck, photoMark } from "./item-rules";
import {
  answerRequestLogic,
  correctCashLogic,
  correctCategoryLogic,
  decidePhotoLogic,
  editItemLogic,
  moveItemLogic,
  moveToBoxLogic,
  receiveItemLogic,
  recordClaimLogic,
  setItemPhotoLogic,
  showOriginalLogic,
  undoAnswerLogic,
  undoClaimLogic,
  undoReceiveLogic,
  type ClaimResult,
  type ReceiveActionResult,
  type SimpleActionResult,
} from "./logic";

function formText(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val : "";
}

async function formPhoto(formData: FormData): Promise<Buffer | null> {
  const file = formData.get("photo");
  return file instanceof File && file.size > 0 ? Buffer.from(await file.arrayBuffer()) : null;
}

async function readItem(supabase: SupabaseClient, itemId: string) {
  const { data, error } = await supabase
    .from("items")
    .select("status, category, original_path, redacted_path, photo_status, photo_by, photo_note, is_cash")
    .eq("id", itemId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error("Could not read the item", { cause: error });
  return data;
}

/** `checking`: AI looks at this photo (`photoMark`) after the answer, and the page waits until it is another one. */
type WithCheck<T> = T & { checking?: string | null };

/** Shows a blurred copy at once where there is none, and starts the check when the photo is not covered yet. */
async function checkLater(supabase: SupabaseClient, itemId: string): Promise<string | null> {
  await blurItemPhoto(itemId);
  const item = await readItem(supabase, itemId);
  if (!item?.original_path || item.status === "claimed") return null;
  const photo = { photoStatus: item.photo_status, photoBy: item.photo_by, redactedPath: item.redacted_path, photoNote: item.photo_note };
  if (!needsCheck({ ...photo, isCash: item.is_cash })) return null;
  after(async () => {
    await checkItemPhoto(itemId);
    await eraseQueuedPhotos(); // the copy that a new one replaced
  });
  return photoMark(photo);
}

function revalidateItemViews() {
  revalidatePath("/staff", "layout");
  revalidatePath("/");
}

export async function receiveItemAction(
  formData: FormData
): Promise<WithCheck<ReceiveActionResult>> {
  await requireStaff();
  const itemId = formText(formData, "itemId");
  const supabase = await createClient();

  const result = await receiveItemLogic(supabase, {
    itemId,
    cashRaw: formText(formData, "cash"),
    slotRaw: formText(formData, "slot"),
    evictToBoxRaw: formText(formData, "evictToBox"),
    loadShelfState: () => loadShelfSnapshot(supabase),
  });

  if (!result.ok) return result;
  revalidateItemViews();
  return { ...result, checking: await checkLater(supabase, itemId) };
}

/** "Check again", and the first look when staff open an item whose photo still waits. */
export async function checkPhotoAction(itemId: string): Promise<WithCheck<SimpleActionResult>> {
  await requireStaff();
  if (!isValidUuid(itemId)) return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  const checking = await checkLater(await createClient(), itemId);
  if (!checking) {
    return { ok: false, error: "There is nothing to check: the photo is covered already, staff hid it, or there is none." };
  }
  return { ok: true, message: "AI looks at the photo now.", checking };
}

/** The original photo of an item, at an address that works for one minute. The database writes who opened it before the address is made. */
export async function showOriginalAction(itemId: string) {
  await requireStaff();
  const supabase = await createClient();
  return showOriginalLogic(supabase, itemId, {
    photoUrl: async () => signedUrl("originals", (await readItem(supabase, itemId))!.original_path),
  });
}

export async function decidePhotoAction(formData: FormData): Promise<SimpleActionResult> {
  await requireStaff();
  const result = await decidePhotoLogic(await createClient(), {
    itemId: formText(formData, "itemId"),
    decision: formText(formData, "decision"),
    redactedPath: formText(formData, "redacted_path"),
  });
  revalidateItemViews();
  return result;
}

export async function answerRequestAction(formData: FormData): Promise<SimpleActionResult> {
  await requireStaff();
  const result = await answerRequestLogic(await createClient(), {
    requestId: formText(formData, "requestId"),
    answer: formText(formData, "answer"),
    seen: formText(formData, "seen"),
    phone: formText(formData, "phone") || null,
  });
  revalidateItemViews();
  return result;
}

export async function moveItemAction(formData: FormData): Promise<SimpleActionResult> {
  await requireStaff();
  const result = await moveItemLogic(await createClient(), {
    itemId: formText(formData, "itemId"),
    to: formText(formData, "to"),
  });
  if (result.ok) revalidateItemViews();
  return result;
}

export async function editItemAction(formData: FormData): Promise<WithCheck<SimpleActionResult>> {
  await requireStaff();
  const itemId = formText(formData, "itemId");
  const supabase = await createClient();
  const result = await editItemLogic(
    supabase,
    itemId,
    formData,
    async () => (await readItem(supabase, itemId))?.category ?? null
  );
  if (!result.ok) return result;
  revalidateItemViews();
  // A thing that is not money any more can show its photo.
  const checking = formData.getAll("changed").includes("item_name") ? await checkLater(supabase, itemId) : null;
  return { ...result, checking };
}

export async function undoReceiveAction(formData: FormData): Promise<SimpleActionResult> {
  await requireStaff();
  const result = await undoReceiveLogic(await createClient(), {
    itemId: formText(formData, "itemId"),
    reason: formText(formData, "reason"),
  });
  if (result.ok) revalidateItemViews();
  return result;
}

export async function undoAnswerAction(formData: FormData): Promise<SimpleActionResult> {
  await requireStaff();
  const result = await undoAnswerLogic(await createClient(), {
    requestId: formText(formData, "requestId"),
    phone: formText(formData, "phone") || null,
  });
  revalidateItemViews();
  return result;
}

export async function undoClaimAction(formData: FormData): Promise<SimpleActionResult> {
  await requireStaff();
  const result = await undoClaimLogic(
    await createClient(),
    { itemId: formText(formData, "itemId"), reason: formText(formData, "reason") },
    { eraseQueuedPhotos }
  );
  if (result.ok) revalidateItemViews();
  return result;
}

export async function moveToBoxAction(
  formData: FormData
): Promise<SimpleActionResult> {
  await requireStaff();
  const itemId = formText(formData, "itemId");
  const supabase = await createClient();

  const result = await moveToBoxLogic(supabase, {
    itemId,
    boxRaw: formText(formData, "box"),
  });

  if (result.ok) {
    revalidateItemViews();
  }
  return result;
}

export async function correctCategoryAction(
  formData: FormData
): Promise<WithCheck<SimpleActionResult>> {
  await requireStaff();
  const itemId = formText(formData, "itemId");
  const supabase = await createClient();

  const result = await correctCategoryLogic(supabase, {
    itemId,
    category: formText(formData, "category"),
    itemName: formText(formData, "item_name"),
  });

  if (!result.ok) return result;
  // An item that becomes private loses its copy, and the public could see that one.
  await eraseQueuedPhotos();
  revalidateItemViews();
  return { ...result, checking: await checkLater(supabase, itemId) };
}

export async function correctCashAction(
  formData: FormData
): Promise<SimpleActionResult> {
  await requireStaff();
  const itemId = formText(formData, "itemId");
  const supabase = await createClient();

  const result = await correctCashLogic(supabase, {
    itemId,
    amountRaw: formText(formData, "amount"),
    reason: formText(formData, "reason"),
  });

  if (result.ok) {
    revalidateItemViews();
  }
  return result;
}

export async function recordClaimAction(
  formData: FormData
): Promise<ClaimResult> {
  await requireStaff();
  const itemId = formText(formData, "itemId");
  const name = formText(formData, "name");
  const loginId = formText(formData, "loginId");
  const consent = formData.get("consent") === "on" || formData.get("consent") === "true";

  const photoBuffer = await formPhoto(formData);

  const supabase = await createClient();
  const result = await recordClaimLogic(
    supabase,
    {
      itemId,
      name,
      loginId,
      consent,
      photoBuffer,
      noPhotoReason: formData.has("noPhotoReason") ? formText(formData, "noPhotoReason") : null,
      toAnother: formData.get("toAnother") === "on",
    },
    {
      keptFor: () => readKeptFor(supabase, itemId),
      isStored: async () => (await readItem(supabase, itemId))?.status === "stored",
      cleanPhoto,
      savePhoto,
      deletePhotos,
    }
  );

  if (result.ok) {
    revalidateItemViews();
  }
  return result;
}

export async function setItemPhotoAction(formData: FormData): Promise<WithCheck<SimpleActionResult>> {
  await requireStaff();
  const itemId = formText(formData, "itemId");
  const supabase = await createClient();
  const result = await setItemPhotoLogic(
    supabase,
    { itemId, photoBuffer: await formPhoto(formData) },
    {
      readStatus: async () => (await readItem(supabase, itemId))?.status ?? null,
      cleanPhoto,
      savePhoto,
      deletePhotos,
      eraseQueuedPhotos,
    }
  );
  if (!result.ok) return result;
  revalidateItemViews();
  return { ...result, checking: await checkLater(supabase, itemId) };
}
