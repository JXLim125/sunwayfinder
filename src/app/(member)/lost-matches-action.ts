"use server";

import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { LostMatchesResult } from "./lost-matches";

/** Needs 60 s or more; the platform default (300 s) is enough, so do not set a lower maxDuration on the page. */
export async function findLostMatchesAction(reportId: string): Promise<LostMatchesResult> {
  const { id } = await requireMember();
  const { findLostMatches } = await import("./lost-matches"); // with sharp and the Anthropic SDK, which the page does not need
  return findLostMatches(id, reportId, await createClient());
}
