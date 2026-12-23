import { isRoomCode, joinPlace, splitPlace, tidyPlace } from "@/lib/places";
import { type Category, type FormDraft } from "@/lib/types";
import { MAX_COLOURS, type ReportKind } from "./rules";

export interface ReportValues {
  kind: ReportKind | "";
  /** False: the AI read the kind, so it does not count as a choice in the next fill. */
  kindChosen: boolean;
  sentence: string;
  category: Category | "";
  itemName: string;
  colours: string[];
  brand: string;
  place: string;
  room: string;
  date: string;
  description: string;
}

export const emptyReport = (today: string, kind: ReportKind | null = null): ReportValues => ({
  kind: kind ?? "",
  kindChosen: kind !== null,
  sentence: "",
  category: "",
  itemName: "",
  colours: [],
  brand: "",
  place: "",
  room: "",
  date: today,
  description: "",
});

/** A saved report as the fields of the form. */
export function valuesOf(report: {
  kind: ReportKind;
  category: string;
  itemName: string | null;
  colours: string[];
  brand: string | null;
  description: string | null;
  place: string;
  happenedOn: string;
}): ReportValues {
  // Cut into place and room only when the two give the same text again. A room code has no room field.
  const cut = splitPlace(report.place);
  const isSame = !isRoomCode(report.place) && joinPlace(tidyPlace(cut.place), cut.room) === report.place;
  return {
    ...emptyReport(report.happenedOn, report.kind),
    category: report.category as Category,
    itemName: report.itemName ?? "",
    colours: report.colours,
    brand: report.brand ?? "",
    description: report.description ?? "",
    ...(isSame ? cut : { place: report.place }),
  };
}

/** The fields that an AI answer fills, with their new values. Only these lose their old error. */
export function filledByAi(read: FormDraft, now: ReportValues): Partial<ReportValues> {
  const next: Partial<ReportValues> = {
    category: read.category,
    itemName: read.item_name ?? "",
    colours: read.colours.slice(0, MAX_COLOURS),
    brand: read.brand ?? "",
    description: read.description,
  };
  if (!now.kindChosen) next.kind = read.kind ?? "";
  // A photo alone does not say where or when, so what was typed there stays.
  if (read.place) {
    // A room code has no room field, so what comes after the code stays in the place.
    const split = isRoomCode(read.place) ? { place: tidyPlace(read.place), room: "" } : splitPlace(read.place);
    next.place = split.place;
    next.room = split.room;
  }
  // Without a day in the text, a day that the user chose before stays too.
  if (read.date_given) next.date = read.date;
  return next;
}
