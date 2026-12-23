import "server-only";

// What the pages need too. Without the Anthropic SDK and sharp, which would make the first opening of every page slow.

export interface Failure<Reason extends string = "unavailable"> {
  ok: false;
  reason: Reason;
}

/** The most letters of one question in the help chat. */
export const MAX_HELP_TEXT = 300;

/** Logs type and status only: a message can hold the student's text or the AI's answer. */
export function failed(step: string, error: unknown, kind?: string): Failure {
  const code = error && typeof error === "object" && "code" in error ? `code ${String(error.code)}` : "error";
  console.error(`AI: ${step}`, kind ?? code);
  return { ok: false, reason: "unavailable" };
}

/** One line of plain text, at most `max` characters as the database counts them. */
export function tidy(text: string, max: number): string {
  const line = text.replace(/[\s\p{Cc}]+/gu, " ").trim();
  return Array.from(line).slice(0, max).join("").trim();
}
