"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { SimpleActionResult } from "../../items/[id]/logic";
import { markFoundLogic, unmarkFoundLogic } from "./logic";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

export async function markFoundAction(formData: FormData): Promise<SimpleActionResult> {
  await requireStaff();
  const result = await markFoundLogic(await createClient(), {
    reportId: text(formData, "reportId"),
    itemId: text(formData, "itemId"),
  });
  revalidatePath("/staff", "layout");
  return result;
}

export async function unmarkFoundAction(formData: FormData): Promise<SimpleActionResult> {
  await requireStaff();
  const result = await unmarkFoundLogic(await createClient(), text(formData, "reportId"));
  revalidatePath("/staff", "layout");
  return result;
}
