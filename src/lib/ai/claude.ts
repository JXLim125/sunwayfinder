import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import sharp from "sharp";
import { z } from "zod";
import { failed, type Failure } from "@/lib/ai/plain";
import { cleanColour } from "@/lib/colours";
import { CATEGORIES, COLOURS, type Colour } from "@/lib/types";

export { tidy, type Failure } from "@/lib/ai/plain";
export type Answer<T> = { ok: true; data: T } | Failure;

const CALL_TIMEOUT_MS = 25_000;

/** One request to Claude, never repeated. Every kind of failure gives the same answer. */
export async function askClaude<S extends z.ZodType>(
  schema: S,
  system: string,
  content: Anthropic.ContentBlockParam[],
  maxTokens = 8000,
  effort: "low" | "medium" = "medium"
): Promise<Answer<z.infer<S>>> {
  try {
    const client = new Anthropic({ maxRetries: 0 }); // a retry would be a call that nobody counted
    const response = await client.messages.parse(
      {
        model: process.env.ANTHROPIC_MODEL!,
        max_tokens: maxTokens,
        system,
        messages: [{ role: "user", content }],
        output_config: { effort, format: zodOutputFormat(schema) },
      },
      // The SDK's own timeout stops at the headers; this one also covers an answer that stops halfway.
      { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) }
    );
    if (response.stop_reason !== "end_turn" || response.parsed_output === null) {
      console.error("AI: claude", `stopped: ${response.stop_reason}`);
      return { ok: false, reason: "unavailable" };
    }
    return { ok: true, data: response.parsed_output };
  } catch (error) {
    return logFailure("claude", error);
  }
}

/** Logs type and status only: a message can hold the student's text or the AI's answer. */
export function logFailure(step: string, error: unknown): Failure {
  let kind: string | undefined;
  if (error instanceof Anthropic.APIUserAbortError) kind = "timeout";
  else if (error instanceof Anthropic.APIConnectionError) kind = "no connection";
  else if (error instanceof Anthropic.APIError) kind = `${error.type} ${error.status}`;
  else if (error instanceof Anthropic.AnthropicError) kind = "bad output or settings";
  return failed(step, error, kind);
}

/** Throws when the buffer is not a photo. */
export async function readImage(photo: Buffer) {
  const { format, width, height } = await sharp(photo).metadata();
  if (format !== "webp" && format !== "jpeg" && format !== "png") throw new Error("not a photo");
  const block: Anthropic.ImageBlockParam = {
    type: "image",
    source: { type: "base64", media_type: `image/${format}`, data: photo.toString("base64") },
  };
  return { block, width, height };
}

// The API may change the capitals of a fixed value.
const lower = (value: unknown) => (typeof value === "string" ? value.toLowerCase() : value);
export const categoryField = z.preprocess(lower, z.enum(CATEGORIES));
export const coloursField = z.array(z.string());
export const COLOUR_HELP = `short English names. Use one of these where it fits: ${COLOURS.join(", ")}. Else use the exact name, such as maroon, transparent blue or rainbow.`;

/** At most 5 different colour names; what is no colour name is left out. */
export function tidyColours(colours: string[], change: (colour: Colour) => Colour = (colour) => colour): Colour[] {
  const clean = colours.flatMap((colour) => cleanColour(colour) ?? []);
  return [...new Set(clean.map(change))].slice(0, 5);
}
