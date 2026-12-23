import "server-only";
import { tidy } from "@/lib/ai/claude";
import { countOrRefuse, type AiFailure } from "@/lib/ai/limits";
import { readReport } from "@/lib/ai/uncounted";
import { joinPlace, PLACE_NAMES, splitPlace, suggestPlaces } from "@/lib/places";
import type { FormDraft } from "@/lib/types";

export const MAX_REPORT_TEXT = 500;
const MAX_PLACE = 100; // as in the database

export type FillFormResult =
  | { ok: true; draft: FormDraft }
  | { ok: false; reason: AiFailure | "not_item" };

/**
 * "Library basement, near the lift" is "Library, Basement 1, near the lift": the words after a known place that name
 * one of its levels or parts in the list. Only a place of the list is taken, so no level is made up.
 */
function placeInList(text: string): string {
  const { place, room } = splitPlace(text);
  const words = room.split(/\s+/).filter(Boolean);
  for (let count = words.length; count > 0; count--) {
    const found = suggestPlaces(`${place} ${words.slice(0, count).join(" ")}`, PLACE_NAMES.length).filter((name) =>
      name.startsWith(`${place}, `)
    );
    const rest = words.slice(count).join(" ").replace(/^[\s,–-]+/, "");
    // "level 2" is not "Level G": a level number after the words is another level.
    if (/^([a-z]?\d+[a-z]?|g|lg)(?!\w)/i.test(rest)) return text;
    const whole = found.length === 1 && joinPlace(found[0], rest);
    if (whole && whole.length <= MAX_PLACE) return whole;
  }
  return text;
}

/**
 * Text, photo or both, counted as one use. Reads at most the first 500 characters.
 * `photo` is a photo that `cleanPhoto` made.
 */
export async function fillForm(userId: string, text: string, photo?: Buffer): Promise<FillFormResult> {
  const input = tidy(text, MAX_REPORT_TEXT);
  if (!input && !photo) return { ok: false, reason: "not_item" };
  const refused = await countOrRefuse(userId, "fill");
  if (refused) return refused;
  const answer = await readReport(input, photo);
  if (!answer.ok) return answer;
  return answer.data ? { ok: true, draft: { ...answer.data, place: placeInList(answer.data.place) } } : { ok: false, reason: "not_item" };
}
