/** What the actions of the item page give back. */
export interface Answer {
  /** The message above the form. */
  error?: string;
  /** The message at the text field. */
  field?: string;
  /** The typed text, so that nothing is lost. */
  proof?: string;
  /** The same two for a visitor, who also gives a name and a phone number. */
  nameField?: string;
  phoneField?: string;
  name?: string;
  phone?: string;
  /** The claim of a visitor is with security. */
  sent?: boolean;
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

const MAX_NAME = 100;
export const NO_NAME = "Enter your name.";
export const LONG_NAME = "Please use at most 100 letters.";
export const NO_PHONE = "Enter your phone number.";
export const BAD_PHONE = "A phone number has 8 to 15 digits. For example 012-345 6789.";

export function nameProblem(text: string): string {
  const { length } = Array.from(text.trim());
  return length === 0 ? NO_NAME : length > MAX_NAME ? LONG_NAME : "";
}

/** As ask_for_item_as_visitor() keeps it: without spaces, dashes, dots and brackets. */
export const cleanPhone = (typed: string) => typed.replace(/[\s.()[\]\u2010-\u2015-]/g, "");

export function phoneProblem(typed: string): string {
  const phone = cleanPhone(typed);
  return phone === "" ? NO_PHONE : /^\+?[0-9]{8,15}$/.test(phone) ? "" : BAD_PHONE;
}

export const NOT_SENT = "We could not send this right now. Your text is still here. Please try again.";
export const NOT_CANCELLED = "We could not cancel this right now. Please try again.";
