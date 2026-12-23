import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { fillForm, MAX_REPORT_TEXT } from "@/lib/ai/fill-form";
import { basicColourOf, cleanColour, MAX_COLOUR_LENGTH } from "@/lib/colours";
import { cleanPhoto, PhotoError } from "@/lib/photos/process";
import { deletePhotos, savePhoto, type PhotoBucket } from "@/lib/photos/store";
import { joinPlace, needsRoom, tidyPlace } from "@/lib/places";
import { CATEGORIES } from "@/lib/types";
import {
  FIRST_VALID_DATE,
  isDbRefusal,
  mapDbReportError,
  mapFillFailure,
  mapPhotoError,
  MAX_COLOURS,
  MAX_NAME,
  MAX_PLACE,
  todayInKualaLumpur,
  type FillResult,
  type RefusedReport,
  type ReportFieldErrors,
  type ReportKind,
} from "./rules";

// For the server actions of a page with <ReportForm>. They check no login: the action calls requireMember() or
// requireStaff() first.

const CHECK_FIELDS = "Please check the highlighted fields and try again.";
const TRY_AGAIN = "Could not save your report right now. Please try again.";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

/** The cleaned photo of a form, null when there is none, or a plain message. */
export async function readFormPhoto(
  formData: FormData
): Promise<{ photo: Buffer | null; photoError?: undefined } | { photoError: string }> {
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { photo: null };
  try {
    return { photo: await cleanPhoto(Buffer.from(await file.arrayBuffer())) };
  } catch (error) {
    return {
      photoError:
        error instanceof PhotoError
          ? mapPhotoError(error.code)
          : "Could not read that photo. Please choose a JPEG, PNG, or WebP image.",
    };
  }
}

/** For the `fill` of <ReportForm>. Stores nothing, and counts as one AI form fill of this person. */
export async function fillFromForm(userId: string, formData: FormData): Promise<FillResult> {
  const sentence = text(formData, "sentence").trim().slice(0, MAX_REPORT_TEXT);
  const read = await readFormPhoto(formData);
  if (read.photoError !== undefined) return { ok: false, photoError: read.photoError };
  if (!sentence && !read.photo) return { ok: false, error: "Type a sentence or add a photo first." };

  const result = await fillForm(userId, sentence, read.photo ?? undefined);
  if (!result.ok) return { ok: false, error: mapFillFailure(result.reason) };

  // A choice that the user made always wins over what the AI read.
  const kind = text(formData, "kind");
  const chosen = kind === "lost" || kind === "found" ? kind : null;
  return { ok: true, draft: { ...result.draft, kind: chosen ?? result.draft.kind } };
}

export function isValidDay(value: string, today: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value) && value >= FIRST_VALID_DATE && value <= today
  );
}

const reportSchema = (today: string) =>
  z.object({
    kind: z.enum(["lost", "found"], { error: "Choose whether you lost or found the item." }),
    category: z.enum(CATEGORIES, { error: "Choose a category from the list." }),
    item_name: z.string().transform((name) => name.replace(/\s+/g, " ").trim()),
    colours: z.array(z.string()).transform((typed, context) => {
      const wrong = (message: string) => context.addIssue({ code: "custom", message });
      const colours = new Set<string>();
      for (const word of typed) {
        const colour = cleanColour(word);
        if (!colour) {
          wrong(`A colour has only letters, at most ${MAX_COLOUR_LENGTH}, for example "dark blue".`);
          return z.NEVER;
        }
        colours.add(colour);
      }
      if (colours.size > MAX_COLOURS) wrong(`Choose at most ${MAX_COLOURS} colours.`);
      return [...colours];
    }),
    brand: z.string().trim().max(60, { error: "Brand must be 60 characters or fewer." }),
    place: z
      .string()
      .trim()
      .min(1, { error: "Enter where the item was lost or found." })
      .max(MAX_PLACE, { error: `Place must be ${MAX_PLACE} characters or fewer.` }),
    room: z.string().trim(),
    date: z.string().refine((day) => isValidDay(day, today), {
      error: `Enter a valid date between ${FIRST_VALID_DATE} and ${today}.`,
    }),
    description: z.string().trim().max(500, { error: "Description must be 500 characters or fewer." }),
  });

/** What depends on two fields. */
function crossErrors({ category, item_name: name, place, room }: z.infer<ReturnType<typeof reportSchema>>): ReportFieldErrors {
  const errors: ReportFieldErrors = {};
  if (category === "other") {
    if (!name) errors.item_name = "What is it? Type its name, for example: laptop charger.";
    else if ([...name].length > MAX_NAME) errors.item_name = `Use at most ${MAX_NAME} letters.`;
    else if (/\p{Cc}/u.test(name)) errors.item_name = "Use only letters and numbers.";
  }
  if (!room && needsRoom(place)) {
    errors.room = 'Add the room or spot, for example "3-12" or "Level 1, near the lift".';
  } else if (joinPlace(tidyPlace(place), room).length > MAX_PLACE) {
    errors[room ? "room" : "place"] = `Place and room together can have at most ${MAX_PLACE} characters.`;
  }
  return errors;
}

export interface SavedReport {
  ok: true;
  kind: ReportKind;
  id: string;
  refNo: string;
  hasPhoto: boolean;
}

/** The session client of the reporter. */
export type ReportDb = Pick<SupabaseClient, "rpc">;

type Report = z.infer<ReturnType<typeof reportSchema>>;

/** The checked fields and the saved photo, or what is wrong. */
async function readReport(
  formData: FormData,
  kind: string,
  today: string
): Promise<{ ok: true; report: Report; place: string; bucket: PhotoBucket; photoPath: string | null } | RefusedReport> {
  const parsed = reportSchema(today).safeParse({
    kind,
    category: text(formData, "category"),
    item_name: text(formData, "item_name"),
    colours: formData.getAll("colours").filter((colour) => colour !== ""),
    brand: text(formData, "brand"),
    place: text(formData, "place"),
    room: text(formData, "room"),
    date: text(formData, "date"),
    description: text(formData, "description"),
  });
  let fieldErrors: ReportFieldErrors = {};
  if (parsed.success) fieldErrors = crossErrors(parsed.data);
  else for (const { path, message } of parsed.error.issues) fieldErrors[String(path[0])] ??= message;
  if (!parsed.success || Object.keys(fieldErrors).length > 0) return { ok: false, formError: CHECK_FIELDS, fieldErrors };
  const report = parsed.data;

  const read = await readFormPhoto(formData);
  if (read.photoError !== undefined) return { ok: false, fieldErrors: { photo: read.photoError } };
  const bucket = report.kind === "found" ? "originals" : "lost";
  let photoPath: string | null = null;
  try {
    if (read.photo) photoPath = await savePhoto(bucket, read.photo);
  } catch {
    return { ok: false, fieldErrors: { photo: "Could not upload your photo right now. Please try again." } };
  }
  return { ok: true, report, place: joinPlace(tidyPlace(report.place), report.room), bucket, photoPath };
}

/** What both functions of the database take. */
const describe = (report: Report) => ({
  category: report.category,
  item_name: report.category === "other" ? report.item_name : null,
  colours: report.colours,
  basic_colours: [...new Set(report.colours.map(basicColourOf).filter((colour) => colour !== null))],
  brand: report.brand,
  description: report.description,
});

interface DbError {
  message: string;
  details?: string;
  /** Empty when no answer came from the database. */
  code?: string;
}

const erase = (bucket: PhotoBucket, paths: string[]) =>
  deletePhotos(bucket, paths).catch((problem) => console.error("Could not erase a photo that no report uses", problem));

/** Nobody would ever use this copy. When the connection broke, the report may be saved, so the photo stays. */
async function eraseUnused(bucket: PhotoBucket, photoPath: string | null, error: DbError | null) {
  if (photoPath && (error?.code || isDbRefusal(error?.message))) await erase(bucket, [photoPath]);
}

function refused(error: DbError | null): RefusedReport {
  const { field, message } = mapDbReportError(error?.message);
  return field
    ? { ok: false, formError: CHECK_FIELDS, fieldErrors: { [field]: message } }
    : { ok: false, formError: message, fieldErrors: {} };
}

/**
 * Checks the fields of <ReportForm>, saves the photo and makes the report. `kind` is for a page that takes only that
 * one. After a found report with a photo, run checkItemPhoto(id) in after().
 */
export async function createReport(
  formData: FormData,
  db: ReportDb,
  { kind, today = todayInKualaLumpur() }: { kind?: ReportKind; today?: string } = {}
): Promise<SavedReport | RefusedReport> {
  const read = await readReport(formData, kind ?? text(formData, "kind"), today);
  if (!read.ok) return read;
  const { report, place, bucket, photoPath } = read;
  const found = report.kind === "found";
  let answer: { data: unknown; error: DbError | null };
  try {
    answer = await db
      .rpc(found ? "create_found_report" : "create_lost_report", {
        ...describe(report),
        ...(found ? { found_place: place, found_on: report.date } : { lost_place: place, lost_on: report.date }),
        photo_path: photoPath,
        check_similar: text(formData, "send_anyway") !== "1",
      })
      .single();
  } catch {
    return { ok: false, formError: TRY_AGAIN, fieldErrors: {} };
  }

  const saved = answer.data as { id: string; ref_no: string } | null;
  if (!answer.error && saved?.ref_no) {
    return { ok: true, kind: report.kind, id: saved.id, refNo: saved.ref_no, hasPhoto: photoPath !== null };
  }
  await eraseUnused(bucket, photoPath, answer.error);
  if (answer.error?.message === "similar_report") return { ok: false, similarTo: answer.error.details ?? "", fieldErrors: {} };
  return refused(answer.error);
}

export interface ChangedReport {
  ok: true;
  newPhoto: boolean;
}

/**
 * Checks the fields of <ReportForm edit> and changes an own report. The database checks whose it is and whether it is
 * still open. After a found report with a new photo or category, run checkItemPhoto(id) in after().
 */
export async function editReport(
  formData: FormData,
  db: ReportDb,
  { kind, id, today = todayInKualaLumpur() }: { kind: ReportKind; id: string; today?: string }
): Promise<ChangedReport | RefusedReport> {
  const read = await readReport(formData, kind, today);
  if (!read.ok) return read;
  const { report, place, bucket, photoPath } = read;
  let answer: { data: unknown; error: DbError | null };
  try {
    // Without a photo path the old photo stays.
    answer = await db.rpc("edit_report", { kind, id, ...describe(report), place, on_date: report.date, photo_path: photoPath });
  } catch {
    return { ok: false, formError: TRY_AGAIN, fieldErrors: {} };
  }
  if (answer.error) {
    await eraseUnused(bucket, photoPath, answer.error);
    return refused(answer.error);
  }
  for (const old of (answer.data ?? []) as { bucket: PhotoBucket; path: string }[]) await erase(old.bucket, [old.path]);
  return { ok: true, newPhoto: photoPath !== null };
}
