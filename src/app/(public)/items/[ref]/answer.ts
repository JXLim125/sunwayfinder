/** What the two actions of the item page give back. */
export interface Answer {
  /** The message above the form. */
  error?: string;
  /** The message at the text field. */
  field?: string;
  /** The typed text, so that nothing is lost. */
  proof?: string;
  cancelled?: boolean;
}

export const START: Answer = {};

const MAX_PROOF = 2000;
export const NO_PROOF = "Describe something that is not in the photo.";
export const LONG_PROOF = "Please use at most 2,000 letters.";

/** What is wrong with the text, or "". An emoji is one letter, as in the database. */
export function proofProblem(text: string): string {
  const { length } = Array.from(text.trim());
  return length === 0 ? NO_PROOF : length > MAX_PROOF ? LONG_PROOF : "";
}

export const NOT_SENT = "We could not send this right now. Your text is still here. Please try again.";
export const NOT_CANCELLED = "We could not cancel this right now. Please try again.";
