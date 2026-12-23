import "server-only";
import { createClient } from "@supabase/supabase-js";

// Skips every access rule of the database. Use it only after your own role check.
export function adminClient(fetch?: typeof globalThis.fetch) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch },
  });
}
