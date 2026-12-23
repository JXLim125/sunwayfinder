"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { FillResult, RefusedReport } from "@/components/report-fields/rules";
import { createReport, fillFromForm } from "@/components/report-fields/server";
import { requireStaff } from "@/lib/auth";
import { blurItemPhoto, checkItemPhoto } from "@/lib/photo-check";
import { createClient } from "@/lib/supabase/server";
import { loadShelfSnapshot } from "../items/[id]/data";
import { handInLogic, type HandedIn } from "./logic";

export async function fillAtDeskAction(formData: FormData): Promise<FillResult> {
  const staff = await requireStaff();
  return fillFromForm(staff.id, formData);
}

export async function handInAction(formData: FormData): Promise<HandedIn | RefusedReport> {
  await requireStaff();
  const supabase = await createClient();
  const result = await handInLogic(supabase, formData, {
    create: () => createReport(formData, supabase, { kind: "found" }),
    loadShelfState: () => loadShelfSnapshot(supabase),
  });
  if (!result.ok) return result;
  if (result.hasPhoto) {
    await blurItemPhoto(result.id); // so that the item has a photo at once
    after(() => checkItemPhoto(result.id));
  }
  revalidatePath("/staff", "layout");
  revalidatePath("/");
  return result;
}
