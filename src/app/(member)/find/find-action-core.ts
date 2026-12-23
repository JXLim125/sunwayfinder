import "server-only";
import { todayInKualaLumpur } from "@/components/report-fields/rules";
import { isValidDay, readFormPhoto } from "@/components/report-fields/server";
import type { FindMatchesResult } from "@/lib/ai/match";
import type { Category, PossibleMatch } from "@/lib/types";
import { mapFindFailure } from "../member-helpers";

export type FindActionResult =
  | { ok: true; category: Category; matches: PossibleMatch[] }
  | { ok: false; error?: string; photoError?: string; dateError?: string };

export async function runFindAction(
  userId: string,
  formData: FormData,
  findMatches: (userId: string, photo: Buffer, lostOn?: string) => Promise<FindMatchesResult>,
  today = todayInKualaLumpur()
): Promise<FindActionResult> {
  const read = await readFormPhoto(formData);
  if (read.photoError !== undefined) return { ok: false, photoError: read.photoError };
  if (!read.photo) return { ok: false, photoError: "Please choose a photo of your item." };
  const lostOn = formData.get("lost_on") || undefined;
  if (lostOn !== undefined && (typeof lostOn !== "string" || !isValidDay(lostOn, today))) {
    return { ok: false, dateError: "Choose a day up to today, or leave it empty." };
  }

  // The student's search photo is never stored.
  const result = await findMatches(userId, read.photo, lostOn);
  return result.ok
    ? { ok: true, category: result.category, matches: result.matches }
    : { ok: false, error: mapFindFailure(result.reason) };
}
