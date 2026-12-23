import type { AiFailure } from "@/lib/ai/limits";
import type { PhotoErrorCode } from "@/lib/photos/process";
import { isRoomCode, NOT_SURE_WHERE } from "@/lib/places";
import type { Category, FormDraft } from "@/lib/types";

// What the form and the server both know about a report. The checks of the server are in server.ts.

export type ReportKind = "lost" | "found";

export const MAX_PLACE = 100; // place and room together, as in the database
export const MAX_NAME = 40;
export const MAX_COLOURS = 5;
export const FIRST_VALID_DATE = "2020-01-01";
/** Lost and found together, as in the database. */
export const DAILY_REPORTS = 10;

/** For each person, as in the database. */
const DAILY_EDITS = 30;

/** The words for each wrong field, by its name in the form. A page can add fields of its own. */
export type ReportFieldErrors = Partial<Record<string, string>>;

export type FillResult =
  | { ok: true; draft: FormDraft }
  | { ok: false; error: string; photoError?: undefined }
  | { ok: false; error?: undefined; photoError: string };

export interface RefusedReport {
  ok: false;
  formError?: string;
  fieldErrors: ReportFieldErrors;
  /** The number of an own report that is very like this one. The form then asks "Send it anyway?". */
  similarTo?: string;
}

// The top to bottom order of the page. Each field has the id `report-<name>`.
const FIELD_ORDER = [
  "kind", "category", "item_name", "date", "photo", "colours", "place", "room", "brand", "description",
];

export function firstErrorFieldId(errors: ReportFieldErrors): string | null {
  const first = [...FIELD_ORDER, ...Object.keys(errors)].find((name) => errors[name]);
  return first ? `report-${first}` : null;
}

export function todayInKualaLumpur(now: Date = new Date()): string {
  return now.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
}

/** The message of an empty place, with the kind that is chosen. */
export function missingPlace(kind: ReportKind | null): string {
  return kind ? `Enter where you ${kind} the item.` : "Enter where the item was lost or found.";
}

/** A room code is a room already, and without a known place there is nothing to add to. */
export function asksRoom(place: string): boolean {
  return !["", NOT_SURE_WHERE].includes(place.trim()) && !isRoomCode(place);
}

const PHOTO_OF: Partial<Record<Category, string>> = {
  wallet: "Photograph the wallet, open or closed",
  phone: "Photograph the back of the phone",
  laptop: "Photograph the closed laptop",
  card: "Photograph the card",
  keys: "Photograph the keys",
};

/** Under the photo field: what a photo is good for, and who sees it. */
export function photoUse(kind: ReportKind | null): string {
  if (kind === "lost") return "An old photo of it helps us find it. Only security sees it.";
  if (kind === "found") return "A photo helps its owner to know it again. What is private on it is covered first.";
  return "A photo helps us to bring the item and its owner together.";
}

/** For a found private item: what to photograph, and who will see it. */
export function photoHint(kind: ReportKind | null, category: Category | ""): { title: string; text: string } | null {
  const title = kind === "found" && category ? PHOTO_OF[category] : undefined;
  if (!title) return null;
  const covered = category === "wallet" ? "Names and numbers on ID and cards, and money," : "Names, numbers and other private details";
  return { title, text: `${covered} are covered before anyone else sees it.` };
}

export function mapPhotoError(code: PhotoErrorCode): string {
  switch (code) {
    case "not_an_image":
      return "Please upload a valid JPEG, PNG, or WebP image.";
    case "too_large":
      return "That photo is too large (4 MB max). Please choose a smaller image.";
    case "too_many_pixels":
      return "That photo resolution is too high. Please choose a smaller image.";
  }
}

export function mapFillFailure(reason: AiFailure | "not_item"): string {
  switch (reason) {
    case "not_item":
      return "Please describe the item you lost or found.";
    case "user_limit":
      return "You have used all 20 AI form fills for today (0 tries left). Try again tomorrow, or fill in the form below by hand.";
    case "site_limit":
      return "AI form fill has reached the daily site limit (0 tries left today). Please fill in the form below by hand.";
    case "unavailable":
      return "AI form fill is unavailable right now. Please fill in the form below by hand.";
  }
}

const DB_FIELD_ERRORS: Partial<Record<string, { field: string; message: string }>> = {
  bad_category: { field: "category", message: "Please choose a category from the list." },
  bad_item_name: { field: "item_name", message: `Say what it is in 1 to ${MAX_NAME} letters.` },
  bad_colours: { field: "colours", message: "Choose at most 5 colours, each up to 30 letters." },
  bad_brand: { field: "brand", message: "Brand must be 60 characters or fewer." },
  bad_description: { field: "description", message: "Description must be 500 characters or fewer." },
  bad_place: { field: "place", message: "Enter a place between 1 and 100 characters." },
  bad_date: { field: "date", message: "Enter a valid date from 2020-01-01 up to today." },
  bad_photo_path: { field: "photo", message: "Could not save that photo. Please choose it again and resubmit." },
  photo_used: { field: "photo", message: "Could not save that photo. Please choose it again and resubmit." },
};
export const SECURITY_HAS_IT = "Security has it now. Ask them to change something.";
const DB_ERRORS: Partial<Record<string, string>> = {
  not_allowed: "You must be logged in to submit a report.",
  too_many_reports: `You have sent ${DAILY_REPORTS} reports today, and that is the most for one day. Please try again tomorrow, or tell the security office.`,
  report_not_found: "This report is not there any more.",
  report_closed: "This report is closed, or security has found something like it, so it cannot be changed.",
  already_received: SECURITY_HAS_IT,
  too_many_edits: `You have changed your reports ${DAILY_EDITS} times today, and that is the most for one day. Please try again tomorrow, or tell the security office.`,
};

export function mapDbReportError(code: string | undefined): { field?: string; message: string } {
  return (
    DB_FIELD_ERRORS[code ?? ""] ?? {
      message: DB_ERRORS[code ?? ""] ?? "Could not save your report right now. Please try again.",
    }
  );
}

/** The database answered with one of its own words, so nothing was saved. Any other error can also be a lost connection. */
export const isDbRefusal = (code: string | undefined) =>
  code === "similar_report" || (code ?? "") in DB_ERRORS || (code ?? "") in DB_FIELD_ERRORS;
