"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import type { FillResult, RefusedReport } from "@/components/report-fields/rules";
import type { SavedReport } from "@/components/report-fields/server";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

// The checks of the form load sharp and the Anthropic SDK. Only a press needs them, not the page.
const server = () => import("@/components/report-fields/server");

export async function fillReportAction(formData: FormData): Promise<FillResult> {
  const { id } = await requireMember();
  return (await server()).fillFromForm(id, formData);
}

export async function submitReportAction(formData: FormData): Promise<SavedReport | RefusedReport> {
  await requireMember();
  const { createReport } = await server();
  const result = await createReport(formData, await createClient());
  if (result.ok) {
    if (result.kind === "found" && result.hasPhoto) {
      const { blurItemPhoto, checkItemPhoto } = await import("@/lib/photo-check");
      await blurItemPhoto(result.id); // so that the item has a photo at once
      after(() => checkItemPhoto(result.id));
    }
    revalidatePath("/my-reports");
  }
  return result;
}
