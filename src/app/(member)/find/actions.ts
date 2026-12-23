"use server";

import { requireMember } from "@/lib/auth";
import type { FindActionResult } from "./find-action-core";

export async function findByPhotoAction(formData: FormData): Promise<FindActionResult> {
  const { id } = await requireMember();
  // They load sharp and the Anthropic SDK. Only a search needs them, not the page.
  const [{ runFindAction }, { findMatches }] = await Promise.all([import("./find-action-core"), import("@/lib/ai/match")]);
  return runFindAction(id, formData, findMatches);
}
