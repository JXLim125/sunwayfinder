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
  /** Its id, the secret that cancels it. */
  id?: string;
  cancelled?: boolean;
  /** The visitor's request cannot be cancelled any more. */
  over?: boolean;
}

export const START: Answer = {};

export const NO_PROOF = "Describe something that is not in the photo.";
export const LONG_PROOF = "Please use at most 2,000 letters.";

/** What is wrong with the text, or "". An emoji is one letter, as in the database. */
function textProblem(text: string, most: number, none: string, long: string): string {
  const { length } = Array.from(text.trim());
  return length === 0 ? none : length > most ? long : "";
}

export const proofProblem = (text: string) => textProblem(text, 2000, NO_PROOF, LONG_PROOF);

export const NO_NAME = "Enter your name.";
export const LONG_NAME = "Please use at most 100 letters.";
export const NO_PHONE = "Enter your phone number.";
export const BAD_PHONE = "A phone number has 8 to 15 digits. For example 012-345 6789.";

export const nameProblem = (text: string) => textProblem(text, 100, NO_NAME, LONG_NAME);

/** As ask_for_item_as_visitor() keeps it: without spaces, dashes, dots and brackets. */
export const cleanPhone = (typed: string) => typed.replace(/[\s.()[\]\u2010-\u2015-]/g, "");

export function phoneProblem(typed: string): string {
  const phone = cleanPhone(typed);
  return phone === "" ? NO_PHONE : /^\+?[0-9]{8,15}$/.test(phone) ? "" : BAD_PHONE;
}

export const NOT_SENT = "We could not send this right now. Your text is still here. Please try again.";
export const NOT_CANCELLED = "We could not cancel this right now. Please try again.";
