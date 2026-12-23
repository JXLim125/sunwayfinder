import type { AiFailure } from "@/lib/ai/limits";

export function mapFindFailure(reason: AiFailure): string {
  switch (reason) {
    case "user_limit":
      return "You have used all 10 photo searches for today (0 tries left). Try again tomorrow, or search the list on the home page.";
    case "site_limit":
      return "Photo search has reached the daily site limit (0 tries left today). Please try again tomorrow, or search the list on the home page.";
    case "unavailable":
      return "Photo search is unavailable right now. Please try again later, or search the list on the home page.";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
