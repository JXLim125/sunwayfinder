import "server-only";
import { logFailure } from "@/lib/ai/claude";
import { countOrRefuse, type AiFailure } from "@/lib/ai/limits";
import type { ShortlistItem } from "@/lib/ai/to-match";
import { comparePhotos, describePhoto, type Candidate } from "@/lib/ai/uncounted";
import { readPhoto } from "@/lib/photos/store";
import { adminClient } from "@/lib/supabase/admin";
import type { Category, PossibleMatch } from "@/lib/types";

const SHORTLIST = 10;
const SHORTLIST_WITH_TIES = 20; // when more items have the same score as the tenth

export type FindMatchesResult =
  | { ok: true; category: Category; matches: PossibleMatch[] }
  | { ok: false; reason: AiFailure };

/**
 * Two Claude calls after each other, up to 25 seconds each. `photo` is a photo that `cleanPhoto` made.
 * `lostOn` (YYYY-MM-DD) leaves out what was found before that day.
 */
export async function findMatches(userId: string, photo: Buffer, lostOn?: string): Promise<FindMatchesResult> {
  const refused = await countOrRefuse(userId, "search"); // counts both calls
  if (refused) return refused;
  const tags = await describePhoto(photo);
  if (!tags.ok) return tags;
  const { category } = tags.data;

  let rows: (ShortlistItem & { original_path: string })[];
  try {
    const { data, error } = await adminClient().rpc("shortlist_items", {
      tags: tags.data,
      limit: SHORTLIST,
      ties_to: SHORTLIST_WITH_TIES,
      found_from: lostOn ?? null,
    });
    if (error) throw error;
    rows = data;
  } catch (error) {
    return logFailure("shortlist", error);
  }
  if (rows.length === 0) return { ok: true, category, matches: [] };

  const read = await Promise.all(
    rows.map(async (item): Promise<Candidate[]> => {
      try {
        return [{ item, photo: await readPhoto("originals", item.original_path) }];
      } catch (error) {
        logFailure("item photo", error);
        return [];
      }
    })
  );
  const answer = await comparePhotos(photo, read.flat());
  return answer.ok ? { ok: true, category, matches: answer.data } : answer;
}
