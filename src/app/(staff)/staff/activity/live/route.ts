import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { WITHOUT_A_THING } from "../../queries";

const HEADERS = { "Cache-Control": "private, no-store" };

/** For history-live.tsx, which asks every 5 seconds: `stamp` is another one when a line of History came or went. */
export async function GET(): Promise<Response> {
  await requireStaff();
  const supabase = await createClient();
  const { data, count, error } = await supabase
    .from("activity_log")
    .select("id", { count: "exact" })
    .is("hidden_at", null)
    .not("action", "in", WITHOUT_A_THING)
    .order("id", { ascending: false })
    .limit(1);
  if (error) {
    console.error("Could not read what is new in History", error);
    return Response.json({ stamp: null }, { status: 503, headers: HEADERS });
  }
  return Response.json({ stamp: `${count ?? 0}:${data[0]?.id ?? 0}` }, { headers: HEADERS });
}
