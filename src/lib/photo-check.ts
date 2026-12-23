import "server-only";
import { checkAndCover } from "@/lib/ai/cover";
import type { AiFailure } from "@/lib/ai/limits";
import { PHOTO_WIDTHS, sizedPhotoPath } from "@/lib/photos/address";
import { blurPhoto, resizeToWidth } from "@/lib/photos/process";
import { deletePhotos, readPhoto, savePhoto, savePhotoAt } from "@/lib/photos/store";
import { adminClient } from "@/lib/supabase/admin";
import { BLURRED, type Box, type Category, type Tags } from "@/lib/types";

/** `clear`: nothing had to be covered. `skipped`: there is no photo, it is covered already, or staff decided about it. */
export type PhotoCheckResult = { ok: true; shown: "covered" | "clear" | "blurred" } | { ok: false; reason: AiFailure | "skipped" };

interface ItemRow {
  reporter_id: string;
  received_by: string | null;
  category: Category;
  status: string;
  original_path: string;
  photo_status: string;
  photo_by: "ai" | "staff" | null;
  photo_blurred: boolean;
  is_cash: boolean;
  deleted_at: string | null;
}

const SKIPPED = { ok: false, reason: "skipped" } as const;
const WHOLE_PHOTO: Box[] = [{ x: 0, y: 0, width: 1, height: 1 }];

// shortcut: one job for each item on this server only. When two servers check one item, both results are safe and a
// covered copy is never replaced by a blurred one. Keep the state in the database when that costs too many AI calls.
const running = new Map<string, { work: Promise<PhotoCheckResult>; seen?: ItemRow }>();

/**
 * Covers the private parts of an item's photo and shows the copy. Until then, and when AI is not sure or does not
 * answer, a blurred copy is shown. Reads and writes with the secret key, so the caller checks first that this person may
 * touch the item. It takes 10 to 60 seconds: run it in `after()`. It never throws, and it is safe to run it twice.
 * `again` also takes a photo that is covered already.
 */
export function checkItemPhoto(itemId: string, again = false): Promise<PhotoCheckResult> {
  const before = running.get(itemId);
  if (before) return before.work.then((result) => afterwards(itemId, again, before.seen, result));
  const job: { work: Promise<PhotoCheckResult>; seen?: ItemRow } = {
    work: Promise.resolve()
      .then(() => check(itemId, again, (item) => void (job.seen = item)))
      .finally(() => running.delete(itemId)),
  };
  running.set(itemId, job);
  return job.work;
}

/** The answer of the check that ran already, or a new check when the item is another one since. */
async function afterwards(itemId: string, again: boolean, seen: ItemRow | undefined, result: PhotoCheckResult): Promise<PhotoCheckResult> {
  try {
    const now = await readItem(itemId);
    return now && !(seen && isSame(now, seen)) ? checkItemPhoto(itemId, again) : result;
  } catch (problem) {
    logProblem("check", problem);
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * Shows a blurred copy of a photo that nobody has checked. It takes about a second and asks no AI, so call it in the
 * request itself: then the item has a photo from the start. The caller checks the person. It never throws.
 */
export async function blurItemPhoto(itemId: string): Promise<void> {
  try {
    const item = await readItem(itemId);
    if (item && item.photo_status !== "approved") await saveBlurred(itemId, item, await readPhoto("originals", item.original_path));
  } catch (problem) {
    logProblem("blur", problem);
  }
}

/** Null when nobody may change its photo, or when there is none. */
async function readItem(itemId: string): Promise<ItemRow | null> {
  const { data, error } = await adminClient()
    .from("items")
    .select("reporter_id, received_by, category, status, original_path, photo_status, photo_by, photo_blurred, is_cash, deleted_at")
    .eq("id", itemId)
    .maybeSingle();
  if (error) throw error;
  const item = data as ItemRow | null;
  return !item?.original_path || item.deleted_at || item.status === "claimed" || item.photo_by === "staff" ? null : item;
}

const isCovered = (item: ItemRow) => item.photo_status === "approved" && !item.photo_blurred;
/** What a cover depends on. When one of them changed, a cover that was made before is worth nothing. */
const isSame = (a: ItemRow, b: ItemRow) => a.category === b.category && a.is_cash === b.is_cash && a.original_path === b.original_path;

/**
 * False when the photo changed or staff decided in the meantime: then nothing is saved. "changed": the same for a cover
 * that was made for another category.
 */
async function save(
  itemId: string,
  item: ItemRow,
  photo: Buffer,
  values: { tags: Tags | null; boxes: Box[]; note: string }
): Promise<boolean | "changed"> {
  const copy = await savePhoto("redacted", photo);
  const erase = () => deletePhotos("redacted", [copy]).catch((problem) => logProblem("erase the copy", problem));
  try {
    // Wait for every copy to settle before erasing on error, so no late upload stays behind.
    const sized = await Promise.allSettled(
      PHOTO_WIDTHS.map(async (width) => {
        const small = await resizeToWidth(photo, width);
        await savePhotoAt("redacted", sizedPhotoPath(copy, width), small);
      })
    );
    const failed = sized.find((entry): entry is PromiseRejectedResult => entry.status === "rejected");
    if (failed) throw failed.reason;
    // After the upload, so that hardly any time is left. A blurred copy is right for every category.
    const now = values.note === BLURRED ? item : await readItem(itemId);
    if (!now || !isSame(now, item)) {
      await erase();
      return now ? "changed" : false;
    }
    const { data, error } = await adminClient().rpc("save_ai_photo", {
      item: itemId,
      original_path: item.original_path,
      redacted_path: copy,
      decision: "approved",
      ...values,
    });
    if (error) throw error;
    if (data !== false) return true;
  } catch (problem) {
    await erase();
    throw problem;
  }
  await erase();
  return false;
}
const saveBlurred = async (itemId: string, item: ItemRow, original: Buffer, tags: Tags | null = null) =>
  (await save(itemId, item, await blurPhoto(original), { tags, boxes: WHOLE_PHOTO, note: BLURRED })) === true;

async function check(itemId: string, again: boolean, see: (item: ItemRow) => void): Promise<PhotoCheckResult> {
  try {
    const item = await readItem(itemId);
    const isShown = item?.photo_status === "approved";
    if (!item || (isCovered(item) && !again) || (item.is_cash && isShown)) return SKIPPED;

    see(item);
    const original = await readPhoto("originals", item.original_path);
    if (!isShown && !(await saveBlurred(itemId, item, original))) return SKIPPED;
    // The colour of a banknote says the amount too, and the owner is asked for that.
    if (item.is_cash) return { ok: true, shown: "blurred" };

    const result = await checkAndCover(item.received_by ?? item.reporter_id, original, item.category);
    if (result.ok && result.publish) {
      const { covered, boxes, tags, note } = result;
      const saved = await save(itemId, item, covered, { tags, boxes, note });
      const now = await readItem(itemId);
      if (!now) return SKIPPED;
      if (!isSame(now, item)) {
        // It changed at the moment of the save: a card must not stay with the cover of a wallet.
        if (saved === true && now.original_path === item.original_path) await saveBlurred(itemId, now, original);
        return check(itemId, again, see);
      }
      return saved === true ? { ok: true, shown: boxes.length ? "covered" : "clear" } : SKIPPED;
    }

    if (result.ok) console.error("Photo check: blurred.", result.note);
    const now = await readItem(itemId);
    if (!now) return SKIPPED;
    if (!isSame(now, item)) return check(itemId, again, see);
    const answer: PhotoCheckResult = result.ok ? { ok: true, shown: "blurred" } : result;
    // Another try may have covered it. And an older cover was safe, so it stays when AI does not answer.
    if (isCovered(now) && !(again && result.ok)) return answer;
    // A new copy also after a blurred one, so that the page of the item sees that this try is over.
    return (await saveBlurred(itemId, item, original, result.ok ? result.tags : null)) ? answer : SKIPPED;
  } catch (problem) {
    logProblem("check", problem);
    return { ok: false, reason: "unavailable" };
  }
}

function logProblem(step: string, problem: unknown) {
  const { code, message } = (problem ?? {}) as { code?: string; message?: string };
  console.error(`Photo check: ${step}`, code ?? message);
}
