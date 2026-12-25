import { PhotoError } from "@/lib/photos/process";
import type { PhotoBucket } from "@/lib/photos/store";
import { basicColourOf, cleanColour } from "@/lib/colours";
import { tidyPlace } from "@/lib/places";
import { isValidUuid } from "../../dates";
import { isSamePerson, NAME_MISSING } from "./item-rules";
import {
  extractDbErrorCode,
  mapDbError,
  mapPhotoError,
  type DbErrorCode,
  type SupabaseErrorLike,
} from "../../errors";

export {
  categoryChangeMakesDetailsPublic,
  needsCashReminder,
} from "./item-rules";

export interface RpcClientLike {
  rpc(
    fn: string,
    args?: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: SupabaseErrorLike | null }>;
}

export interface FreeSlotOption {
  id: number;
  label: string;
}

export interface OldestShelfItemInfo {
  id: string;
  ref_no: string;
  title: string;
  slot_id: number;
  slot_label: string;
  received_at: string;
}

export interface ShelfSnapshot {
  freeSlots: FreeSlotOption[];
  oldestItem: OldestShelfItemInfo | null;
}

export type ReceiveActionResult =
  | {
      ok: true;
      message: string;
      slotLabel: string;
      evictedRefNo: string | null;
      evictedTo: string | null;
    }
  | {
      ok: false;
      error: string;
      code?: DbErrorCode | null;
      shelf?: ShelfSnapshot;
    };

function parsePositiveInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function parseMoneyInput(raw: string): { valid: boolean; value: number | null } {
  const trimmed = raw.trim();
  if (trimmed === "") return { valid: true, value: null };
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return { valid: false, value: null };
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0 || n >= 100_000_000) {
    return { valid: false, value: null };
  }
  return { valid: true, value: n };
}

export async function receiveItemLogic(
  client: RpcClientLike,
  input: {
    itemId: string;
    cashRaw: string;
    slotRaw: string;
    evictToBoxRaw: string;
    loadShelfState: () => Promise<ShelfSnapshot>;
  }
): Promise<ReceiveActionResult> {
  if (!isValidUuid(input.itemId)) {
    return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  }

  const parsedCash = parseMoneyInput(input.cashRaw);
  if (!parsedCash.valid) {
    return { ok: false, error: mapDbError({ message: "bad_amount" }) };
  }

  const slot = parsePositiveInt(input.slotRaw);
  if (slot === null) {
    return { ok: false, error: mapDbError({ message: "slot_required" }) };
  }

  const evictToBox =
    input.evictToBoxRaw.trim() === ""
      ? null
      : parsePositiveInt(input.evictToBoxRaw);
  if (input.evictToBoxRaw.trim() !== "" && evictToBox === null) {
    return { ok: false, error: mapDbError({ message: "bad_box" }) };
  }

  const { data, error } = await client.rpc("receive_item", {
    item: input.itemId,
    cash: parsedCash.value,
    slot,
    evict_to_box: evictToBox,
  });

  if (error) {
    const code = extractDbErrorCode(error);
    if (
      code === "oldest_changed" ||
      code === "shelf_not_full" ||
      code === "slot_taken" ||
      code === "shelf_full" ||
      code === "bad_slot"
    ) {
      const shelf = await input.loadShelfState();
      return {
        ok: false,
        error: mapDbError(error),
        code,
        shelf,
      };
    }
    return { ok: false, error: mapDbError(error), code };
  }

  const row = Array.isArray(data)
    ? (data[0] as {
        slot_label?: string;
        evicted_ref_no?: string | null;
        evicted_to?: string | null;
      } | undefined)
    : (data as {
        slot_label?: string;
        evicted_ref_no?: string | null;
        evicted_to?: string | null;
      } | null);

  const slotLabel = row?.slot_label ?? "";
  const evictedRefNo = row?.evicted_ref_no ?? null;
  const evictedTo = row?.evicted_to ?? null;

  const message =
    evictedRefNo && evictedTo
      ? `Item received into slot ${slotLabel}. ${evictedRefNo} was moved to ${evictedTo}.`
      : `Item received into slot ${slotLabel}.`;

  return {
    ok: true,
    message,
    slotLabel,
    evictedRefNo,
    evictedTo,
  };
}

/**
 * True when the database said no, so nothing was saved. Any other failure can hide a saved change,
 * and then the uploaded photo may be in use.
 */
function wasRefused(error: SupabaseErrorLike): boolean {
  return extractDbErrorCode(error) !== null || error.code === "42501";
}

type DeletePhotos = (bucket: PhotoBucket, paths: string[]) => Promise<void>;

/** For a photo that nothing points to. A failure leaves an unused file and must not undo the step. */
async function eraseUnused(deletePhotos: DeletePhotos, bucket: PhotoBucket, path: string) {
  try {
    await deletePhotos(bucket, [path]);
  } catch (error) {
    console.error(`Could not erase an unused photo in ${bucket}`, error);
  }
}

/** Hides the photo from everybody but staff, or shows the covered copy again that staff hid before. */
export async function decidePhotoLogic(
  client: RpcClientLike,
  input: {
    itemId: string;
    decision: string;
    /** The covered copy on the screen, so that nobody shows one they did not see. */
    redactedPath: string;
  }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.itemId)) {
    return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  }
  if (input.decision !== "approved" && input.decision !== "hidden") {
    return { ok: false, error: mapDbError({ message: "bad_decision" }) };
  }
  const show = input.decision === "approved";
  const { error } = await client.rpc("decide_photo", {
    item: input.itemId,
    decision: input.decision,
    redacted_path: show ? input.redactedPath.trim() || null : null,
  });
  if (error) return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  return { ok: true, message: show ? "The covered photo is shown again." : "The photo is hidden. Only staff can open it." };
}

/** The original shows what is private. Activity has the name of the staff member before the photo is given. */
export async function showOriginalLogic(
  client: RpcClientLike,
  itemId: string,
  deps: { photoUrl: () => Promise<string> }
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!isValidUuid(itemId)) return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  const { error } = await client.rpc("log_original_view", { item: itemId });
  if (error) return { ok: false, error: mapDbError(error) };
  try {
    return { ok: true, url: await deps.photoUrl() };
  } catch {
    return { ok: false, error: "The photo could not be loaded. Please try again." };
  }
}

export type SimpleActionResult =
  | { ok: true; message: string }
  | { ok: false; error: string; code?: DbErrorCode | null };

export async function moveToBoxLogic(
  client: RpcClientLike,
  input: { itemId: string; boxRaw: string }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.itemId)) {
    return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  }
  const box = parsePositiveInt(input.boxRaw);
  if (box === null) {
    return { ok: false, error: mapDbError({ message: "bad_box" }) };
  }

  const { error } = await client.rpc("move_to_box", {
    item: input.itemId,
    box,
  });
  if (error) {
    return {
      ok: false,
      error: mapDbError(error),
      code: extractDbErrorCode(error),
    };
  }
  return { ok: true, message: "Item moved to storage box." };
}

/** `to` is "slot:7" or "box:41", the value of the one list with all places. */
export async function moveItemLogic(
  client: RpcClientLike,
  input: { itemId: string; to: string }
): Promise<SimpleActionResult> {
  const [, kind, id] = /^(slot|box):(\d+)$/.exec(input.to) ?? [];
  if (kind === "box") return moveToBoxLogic(client, { itemId: input.itemId, boxRaw: id });
  if (!isValidUuid(input.itemId)) return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  const slot = parsePositiveInt(id ?? "");
  if (slot === null) return { ok: false, error: mapDbError({ message: "slot_required" }) };
  const { error } = await client.rpc("move_to_slot", { item: input.itemId, slot });
  if (error) return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  return { ok: true, message: "Item moved. Put it in its new slot now." };
}

/** The answer to "This is mine". `seen` is the status on the screen: the second of two staff members changes nothing. */
export async function answerRequestLogic(
  client: RpcClientLike,
  input: { requestId: string; answer: string; seen: string; phone?: string }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.requestId)) return { ok: false, error: mapDbError({ message: "request_not_found" }) };
  if (!["ready", "declined"].includes(input.answer) || !["open", "ready"].includes(input.seen)) {
    return { ok: false, error: mapDbError({ message: "bad_answer" }) };
  }
  const { error } = await client.rpc("answer_request", {
    id: input.requestId,
    answer: input.answer,
    seen: input.seen,
  });
  if (error) return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  if (input.phone) {
    return {
      ok: true,
      message:
        input.answer === "ready"
          ? `The item is kept. A visitor sees no notice, so phone ${input.phone} now.`
          : `Saved. A visitor sees no notice. You can phone ${input.phone}.`,
    };
  }
  return {
    ok: true,
    message:
      input.answer === "ready"
        ? "The item is kept. This person sees a notice to come to the office."
        : "This person sees a notice that it is not theirs.",
  };
}

const TEXT_FACTS = ["item_name", "brand", "description", "found_place", "found_on"] as const;

/** `changed` names the fields that staff changed. Only those are saved, so two staff members do not undo each other. */
export async function editItemLogic(
  client: RpcClientLike,
  itemId: string,
  form: FormData,
  /** As the database has it now, not as the browser says. */
  readCategory: () => Promise<string | null>
): Promise<SimpleActionResult> {
  if (!isValidUuid(itemId)) return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  const changed = form.getAll("changed");
  const facts: Record<string, unknown> = {};
  for (const name of TEXT_FACTS) {
    if (!changed.includes(name)) continue;
    const text = String(form.get(name) ?? "").trim();
    facts[name] = name === "found_place" ? tidyPlace(text) : text;
  }
  // The name is the title of such an item.
  if (facts.item_name === "" && (await readCategory()) === "other") return { ok: false, error: NAME_MISSING };
  if (facts.found_on !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(facts.found_on))) {
    return { ok: false, error: mapDbError({ message: "bad_date" }) };
  }
  if (changed.includes("colours")) {
    const colours = form.getAll("colours").map((colour) => cleanColour(String(colour)));
    if (colours.length > 5 || colours.includes(null)) return { ok: false, error: mapDbError({ message: "bad_colours" }) };
    facts.colours = [...new Set(colours)];
    facts.basic_colours = [...new Set(colours.map((colour) => basicColourOf(colour!)).filter((basic) => basic !== null))];
  }
  if (Object.keys(facts).length === 0) return { ok: false, error: "Nothing is changed yet." };
  const { error } = await client.rpc("edit_item", { item: itemId, ...facts });
  if (error) return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  return { ok: true, message: "Details saved." };
}

export async function correctCategoryLogic(
  client: RpcClientLike,
  input: { itemId: string; category: string; /** Only for the category other. */ itemName?: string }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.itemId)) {
    return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  }
  const category = input.category.trim().toLowerCase();
  if (!category) {
    return { ok: false, error: mapDbError({ message: "bad_category" }) };
  }

  if (category === "other") {
    const name = input.itemName?.trim();
    if (!name) return { ok: false, error: NAME_MISSING };
    // First, so that the item never stands on a page as "Maroon item".
    const { error } = await client.rpc("edit_item", { item: input.itemId, item_name: name });
    if (error) return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  }

  const { error } = await client.rpc("correct_category", {
    item: input.itemId,
    category,
  });
  if (error) {
    return {
      ok: false,
      error: mapDbError(error),
      code: extractDbErrorCode(error),
    };
  }
  return { ok: true, message: "Category updated." };
}

export async function correctCashLogic(
  client: RpcClientLike,
  input: { itemId: string; amountRaw: string; reason: string }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.itemId)) {
    return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  }
  const parsedAmount = parseMoneyInput(input.amountRaw);
  if (!parsedAmount.valid || parsedAmount.value === null) {
    return { ok: false, error: mapDbError({ message: "bad_amount" }) };
  }
  const reason = input.reason.trim();
  if (reason.length < 1 || reason.length > 200) {
    return { ok: false, error: mapDbError({ message: "bad_reason" }) };
  }

  const { error } = await client.rpc("correct_cash", {
    item: input.itemId,
    amount: parsedAmount.value,
    reason,
  });
  if (error) {
    return {
      ok: false,
      error: mapDbError(error),
      code: extractDbErrorCode(error),
    };
  }
  return { ok: true, message: "Cash recorded." };
}

export interface Person {
  name: string;
  /** Empty for a visitor. */
  loginId: string;
  /** Only of a visitor, who has no login and gets no notice. */
  phone?: string;
}

/** As the database saves it: an IC number is often written with hyphens. */
export const cleanLoginId = (typed: string) => typed.replace(/[\s-]/g, "").toUpperCase();

export type ClaimResult = SimpleActionResult & {
  /** Not saved: the item is kept for this person, so staff must say that another one gets it. */
  keptFor?: Person;
};

export async function recordClaimLogic(
  client: RpcClientLike,
  input: {
    itemId: string;
    name: string;
    loginId: string;
    consent: boolean;
    photoBuffer: Buffer | null;
    /** Set when the person refuses the photo: why there is none. */
    noPhotoReason?: string | null;
    /** Staff said yes to giving it to another person than the one it is kept for. */
    toAnother?: boolean;
  },
  deps: {
    isStored: () => Promise<boolean>;
    keptFor: () => Promise<Person | null>;
    deletePhotos: DeletePhotos;
    cleanPhoto: (buffer: Buffer) => Promise<Buffer>;
    savePhoto: (bucket: PhotoBucket, buffer: Buffer) => Promise<string>;
  }
): Promise<ClaimResult> {
  if (!isValidUuid(input.itemId)) {
    return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  }
  const name = input.name.trim();
  if (name.length < 1 || name.length > 100) {
    return { ok: false, error: mapDbError({ message: "bad_name" }) };
  }
  const loginId = cleanLoginId(input.loginId);
  if (!/^[A-Z0-9]{5,20}$/.test(loginId)) {
    return { ok: false, error: mapDbError({ message: "bad_login_id" }) };
  }
  const noPhotoReason = input.noPhotoReason?.trim() ?? null;
  const photo = noPhotoReason === null ? input.photoBuffer : null;
  if (noPhotoReason !== null) {
    if (noPhotoReason.length < 1 || noPhotoReason.length > 200) {
      return { ok: false, error: mapDbError({ message: "bad_reason" }) };
    }
  } else if (!input.consent) {
    return { ok: false, error: mapDbError({ message: "consent_required" }) };
  } else if (!photo || photo.byteLength === 0) {
    return { ok: false, error: "Add a photo of the person with the item, or write why there is none." };
  }

  // Before the upload, so that no photo of a person is kept for a claim that cannot be recorded.
  if (!(await deps.isStored())) {
    return { ok: false, error: mapDbError({ message: "not_stored" }) };
  }

  if (!input.toAnother) {
    const kept = await deps.keptFor();
    if (kept && !isSamePerson(kept, { name, loginId })) {
      return { ok: false, error: `This item is kept for ${kept.name}.`, keptFor: kept };
    }
  }

  let photoPath: string | null = null;
  if (photo) {
    let cleaned: Buffer;
    try {
      cleaned = await deps.cleanPhoto(photo);
    } catch (err) {
      return { ok: false, error: mapPhotoError(err instanceof PhotoError ? err.code : "not_an_image") };
    }
    try {
      photoPath = await deps.savePhoto("claims", cleaned);
    } catch {
      return { ok: false, error: "Could not save the claim photo right now. Please try again." };
    }
  }

  const { error } = await client.rpc("record_claim", {
    item: input.itemId,
    name,
    login_id: loginId,
    photo_path: photoPath,
    consent: photoPath !== null,
    no_photo_reason: noPhotoReason,
  });

  if (error) {
    if (photoPath && wasRefused(error)) await eraseUnused(deps.deletePhotos, "claims", photoPath);
    return {
      ok: false,
      error: mapDbError(error),
      code: extractDbErrorCode(error),
    };
  }

  return {
    ok: true,
    message: "Claim recorded. The item is no longer on the public list.",
  };
}

/** For "Receive" pressed by mistake. The database refuses when anything happened after the receive. */
export async function undoReceiveLogic(
  client: RpcClientLike,
  input: { itemId: string; reason: string }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.itemId)) return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  const reason = input.reason.trim();
  if (reason.length < 1 || reason.length > 200) return { ok: false, error: mapDbError({ message: "bad_reason" }) };
  const { data, error } = await client.rpc("undo_receive", { item: input.itemId, reason });
  if (error) return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  const row = (Array.isArray(data) ? data[0] : data) as { place?: string } | null;
  return { ok: true, message: `The receive is undone. ${row?.place ?? "Its place"} is free again. The item waits to be received.` };
}

/** For "Keep it for this person" or "Not theirs" pressed by mistake. */
export async function undoAnswerLogic(client: RpcClientLike, input: { requestId: string; phone?: string }): Promise<SimpleActionResult> {
  if (!isValidUuid(input.requestId)) return { ok: false, error: mapDbError({ message: "request_not_found" }) };
  const { error } = await client.rpc("undo_answer", { id: input.requestId });
  if (error) return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  return {
    ok: true,
    message: input.phone
      ? `The answer is undone. The request is open again. If you phoned ${input.phone}, phone again.`
      : "The answer is undone. The request is open again, and its notice is gone.",
  };
}

/** Security and admin. The item goes back to storage and the photo of the person is erased. */
export async function undoClaimLogic(
  client: RpcClientLike,
  input: { itemId: string; reason: string },
  deps: { eraseQueuedPhotos: () => Promise<boolean> }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.itemId)) return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  const reason = input.reason.trim();
  if (reason.length < 1 || reason.length > 200) return { ok: false, error: mapDbError({ message: "bad_reason" }) };
  const { data, error } = await client.rpc("undo_claim", { item: input.itemId, reason });
  if (error) return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  const row = (Array.isArray(data) ? data[0] : data) as { photo_path?: string | null; place?: string } | null;
  // The database put the photo on the list to erase, so what fails here is tried again later.
  const erased = await deps.eraseQueuedPhotos();
  const photo = !row?.photo_path
    ? ""
    : erased
      ? " The claim photo is erased."
      : " The claim photo could not be erased yet. The next deletion tries again.";
  return { ok: true, message: `The claim is undone. Put the item in ${row?.place ?? "its place"}.${photo}` };
}

/** Adds or replaces the photo of an item. Cash and claims are other records, which this never touches. */
export async function setItemPhotoLogic(
  client: RpcClientLike,
  input: { itemId: string; photoBuffer: Buffer | null },
  deps: {
    readStatus: () => Promise<string | null>;
    cleanPhoto: (buffer: Buffer) => Promise<Buffer>;
    savePhoto: (bucket: PhotoBucket, buffer: Buffer) => Promise<string>;
    deletePhotos: DeletePhotos;
    eraseQueuedPhotos: () => Promise<boolean>;
  }
): Promise<SimpleActionResult> {
  if (!isValidUuid(input.itemId)) {
    return { ok: false, error: mapDbError({ message: "item_not_found" }) };
  }
  if (!input.photoBuffer || input.photoBuffer.byteLength === 0) {
    return { ok: false, error: "Choose a photo first." };
  }
  const status = await deps.readStatus();
  if (status !== "reported" && status !== "stored") {
    return { ok: false, error: mapDbError({ message: status === "claimed" ? "already_claimed" : "item_not_found" }) };
  }

  let photoPath: string;
  try {
    photoPath = await deps.savePhoto("originals", await deps.cleanPhoto(input.photoBuffer));
  } catch (error) {
    return {
      ok: false,
      error: error instanceof PhotoError ? mapPhotoError(error.code) : "Could not save the photo right now. Please try again.",
    };
  }

  const { error } = await client.rpc("set_item_photo", { item: input.itemId, photo_path: photoPath });
  if (error) {
    if (wasRefused(error)) await eraseUnused(deps.deletePhotos, "originals", photoPath);
    return { ok: false, error: mapDbError(error), code: extractDbErrorCode(error) };
  }
  await deps.eraseQueuedPhotos();
  return { ok: true, message: "Photo saved. AI covers what is private now." };
}
