import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { likelyItemsForOwner } from "@/lib/ai/likely";
import { findMatches, type FindMatchesResult } from "@/lib/ai/match";
import { readPhoto } from "@/lib/photos/store";
import type { PossibleMatch } from "@/lib/types";
import { isUuid, mapFindFailure } from "./member-helpers";

export type LostMatchesResult =
  /** `photoNote`: only the words were compared, and why. */
  | { ok: true; matches: PossibleMatch[]; photoNote?: string }
  | { ok: false; error: string };

/**
 * The stored items that may be this lost thing, by its words and by its photo. They are only possible matches. The page
 * shows 3 of them, without those that the student said No to.
 * With a photo it counts as one photo search and takes up to 50 seconds. `db` is the session client of `userId`.
 */
export async function findLostMatches(
  userId: string,
  reportId: string,
  db: Pick<SupabaseClient, "from">
): Promise<LostMatchesResult> {
  if (!isUuid(reportId)) return { ok: true, matches: [] };
  const { data, error } = await db
    .from("lost_reports")
    .select("status, photo_path, lost_on")
    .eq("id", reportId)
    .eq("reporter_id", userId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { ok: false, error: "Could not compare the items right now. Please try again." };
  if (data?.status !== "open") return { ok: true, matches: [] };

  const [words, photo] = await Promise.all([
    likelyItemsForOwner(userId, reportId),
    data.photo_path ? byPhoto(userId, data.photo_path, data.lost_on) : null,
  ]);
  if (!words.ok && !photo?.ok) return { ok: false, error: "Could not compare the items right now. Please try again." };

  // What looks the same is a better sign than the same words.
  const all = new Map<string, PossibleMatch>();
  for (const match of [...(photo?.ok ? photo.matches : []), ...(words.ok ? words.matches : [])]) {
    if (!all.has(match.itemId)) all.set(match.itemId, match);
  }
  const matches = [...all.values()];
  return photo && !photo.ok
    ? { ok: true, matches, photoNote: `Only the words were compared, not your photo. ${mapFindFailure(photo.reason)}` }
    : { ok: true, matches };
}

async function byPhoto(userId: string, path: string, lostOn: string): Promise<FindMatchesResult> {
  try {
    return await findMatches(userId, await readPhoto("lost", path), lostOn);
  } catch (error) {
    console.error("Could not read the photo of a lost report", error);
    return { ok: false, reason: "unavailable" };
  }
}
