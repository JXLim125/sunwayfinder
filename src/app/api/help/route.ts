import { z } from "zod";
import { answerHelp, MAX_HELP_TEXT, type HelpResult } from "@/lib/ai/help";
import { getProfile } from "@/lib/auth";

// Not a Server Action: the browser sends those one after the other, so logging out would wait for the answer.

export type HelpReply =
  | Extract<HelpResult, { ok: true }>
  | { ok: false; reason: Extract<HelpResult, { ok: false }>["reason"] | "login" };

const MAX_BYTES = 8_000; // four questions of 300 letters, also when each letter has four bytes

// Only the student's own questions come here, never what the assistant said: the browser could make that up.
const Question = z.string().trim().refine((text) => text !== "" && Array.from(text).length <= MAX_HELP_TEXT);
const Body = z.object({ questions: z.array(Question).min(1).max(4) });

/** The last question is the new one, the others are earlier ones of the same talk. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  if (!/^application\/json *(;|$)/i.test(request.headers.get("content-type") ?? "")) return new Response(null, { status: 415 });
  const text = await readText(request);
  if (text === null) return new Response(null, { status: 413 });

  let userId: string | undefined;
  try {
    // Not requireMember(): that would open the login page and take the typed question away.
    userId = (await getProfile("member"))?.id;
  } catch (cause) {
    console.error("The help chat could not read the login", cause);
    return reply({ ok: false, reason: "unavailable" });
  }
  if (!userId) return reply({ ok: false, reason: "login" }, 401);

  const body = Body.safeParse(parse(text));
  if (!body.success) return reply({ ok: false, reason: "bad_question" }, 400);
  return reply(await answerHelp(userId, body.data.questions.map((text) => ({ role: "user", text }))));
}

const reply = (answer: HelpReply, status = 200) =>
  Response.json(answer, { status, headers: { "cache-control": "no-store" } });

/** A Server Action checks this by itself, a route does not. Every browser sends Origin with a POST. */
function sameOrigin({ headers }: Request) {
  const origin = headers.get("origin");
  return origin !== null && URL.canParse(origin) && new URL(origin).host === headers.get("host");
}

/** Null when it is too large. It counts what arrives, because the size in the header can be missing. */
async function readText(request: Request): Promise<string | null> {
  const chunks: Uint8Array[] = [];
  const reader = request.body?.getReader();
  let size = 0;
  for (let part = await reader?.read(); part?.value; part = await reader?.read()) {
    size += part.value.length;
    if (size > MAX_BYTES) {
      void reader?.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks).toString();
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
