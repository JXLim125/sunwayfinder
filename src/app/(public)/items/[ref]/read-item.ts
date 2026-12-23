import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { PublicItem } from "../../public-item";

/** The item, or null when it is not in the cabinet (any more). Asked once per request. */
export const readItem = cache(async (ref: string): Promise<PublicItem | null> => {
  if (!/^F-\d{1,9}$/i.test(ref)) return null;
  const { data, error } = await (await createClient()).rpc("public_item", { ref }).maybeSingle();
  if (error) throw new Error("Could not read the item", { cause: error });
  return data as PublicItem | null;
});
