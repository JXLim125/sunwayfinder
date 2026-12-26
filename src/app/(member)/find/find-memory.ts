import type { FindActionResult } from "./find-action-core";

// The matches of the last photo search, for who opens one and comes back. In memory only: gone after a reload and at log
// out, and only for the same person. The photo is not in it. The server never keeps one: its memory is for everybody.
let last: { userId: string; answer: FindActionResult } | null = null;

export const readLastFind = (userId: string) => (last?.userId === userId ? last.answer : null);

/** Null: a new search began, or another photo was chosen. */
export function keepLastFind(userId: string, answer: FindActionResult | null) {
  last = answer?.ok ? { userId, answer } : null;
}

export const forgetLastFind = () => void (last = null);
