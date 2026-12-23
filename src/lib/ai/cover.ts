import "server-only";
import { countOrRefuse, type AiFailure } from "@/lib/ai/limits";
import { coverPhoto, type CoveredPhoto } from "@/lib/ai/uncounted";
import type { Category } from "@/lib/types";

export type CheckAndCoverResult = ({ ok: true } & CoveredPhoto) | { ok: false; reason: AiFailure };

/**
 * Two to four Claude calls after each other, up to 25 seconds each. `photo` is a photo that `cleanPhoto` made.
 * Nobody has to look at the result: `publish` is false after every doubt, and a failure gives no result at all.
 */
export async function checkAndCover(userId: string, photo: Buffer, category: Category): Promise<CheckAndCoverResult> {
  const answer = await coverPhoto(photo, category, () => countOrRefuse(userId, "check"));
  return answer.ok ? { ok: true, ...answer.data } : answer;
}
