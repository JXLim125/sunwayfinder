import { tabMemory } from "@/lib/tab-memory";
import type { FindActionResult } from "./find-action-core";

// The matches of the last photo search, for who opens one and comes back. In memory only: gone after a reload and at log
// out, and only for the same person. The photo is not in it. The server never keeps one: its memory is for everybody.
const last = tabMemory<FindActionResult>();

export const readLastFind = last.read;

/** Null: a new search began, or another photo was chosen. */
export function keepLastFind(userId: string, answer: FindActionResult | null) {
  last.keep(userId, answer?.ok ? answer : null);
}
