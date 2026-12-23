import "server-only";
import { z } from "zod";
import { decideTopic } from "@/lib/ai/help-topic";
import { countOrRefuse, type AiFailure } from "@/lib/ai/limits";
import { adminClient } from "@/lib/supabase/admin";
import { HELP_ONLY_SITE, MAX_HELP_TEXT, readHelpQuestion, type HelpAnswer, type HelpMessage } from "@/lib/ai/uncounted-help";

export { HELP_ONLY_ALONE, HELP_ONLY_SITE, MAX_HELP_TEXT, type HelpMessage } from "@/lib/ai/uncounted-help";

const LAST_MESSAGES = 4;
const A_DAY = 15; // the limit itself is in consume_ai() in the database
const Messages = z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string() })).min(1);

/** `left`: questions left today, null when it cannot be read. `bad_question`: empty, longer than 300 letters, or not a chat at all. */
export type HelpResult = ({ ok: true; left: number | null } & HelpAnswer) | { ok: false; reason: AiFailure | "bad_question" };

/** Help about this website only, 15 questions a day for each person. The caller checks the login. */
export async function answerHelp(userId: string, messages: HelpMessage[]): Promise<HelpResult> {
  // They come from the browser, so nothing about them is sure.
  const parsed = Messages.safeParse(messages);
  const last = parsed.data?.at(-1);
  const length = Array.from(last?.text.trim() ?? "").length;
  if (last?.role !== "user" || length === 0 || length > MAX_HELP_TEXT) return { ok: false, reason: "bad_question" };
  // Our own words first, without AI and without a count: a fixed answer, or a question that is plainly about something else.
  const topic = decideTopic(parsed.data!.filter(({ role }) => role === "user").map(({ text }) => text));
  if (topic.kind === "unrelated") return { ok: true, about: false, text: HELP_ONLY_SITE, left: await questionsLeft(userId) };
  if (topic.kind === "ready") return { ok: true, about: topic.about, text: topic.answer, left: await questionsLeft(userId) };
  const refused = await countOrRefuse(userId, "chat");
  if (refused) return refused;
  // The count row is in now, so the read can run beside the answer.
  const [answer, left] = await Promise.all([readHelpQuestion(parsed.data!.slice(-LAST_MESSAGES)), questionsLeft(userId)]);
  return answer.ok ? { ok: true, ...answer.data, left } : answer;
}

/** Null when it cannot be read: the answer is there and matters more. */
async function questionsLeft(userId: string): Promise<number | null> {
  try {
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
    const { count, error } = await adminClient()
      .from("ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("kind", "chat")
      .gte("used_at", new Date(`${today}T00:00:00+08:00`).toISOString());
    return error || count === null ? null : Math.max(0, A_DAY - count);
  } catch {
    return null;
  }
}
