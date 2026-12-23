import "server-only";
import { logFailure, type Failure } from "@/lib/ai/claude";
import { adminClient } from "@/lib/supabase/admin";

/** `search` and `check` count two calls for the site. */
export type AiUse = "fill" | "search" | "staff" | "chat" | "check";
export type AiFailure = "user_limit" | "site_limit" | "unavailable";

/** Counts one use in the database. Throws when the count fails, so do not call Claude then. */
export async function countAiUse(userId: string, kind: AiUse): Promise<"ok" | "user_limit" | "site_limit"> {
  const { data, error } = await adminClient().rpc("consume_ai", { user: userId, kind });
  if (error) throw error;
  if (data !== "ok" && data !== "user_limit" && data !== "site_limit") throw new Error("unknown answer");
  return data;
}

/** Null when the AI call may go on. */
export async function countOrRefuse(userId: string, kind: AiUse): Promise<Failure<AiFailure> | null> {
  try {
    const answer = await countAiUse(userId, kind);
    return answer === "ok" ? null : { ok: false, reason: answer };
  } catch (error) {
    return logFailure("count", error);
  }
}
