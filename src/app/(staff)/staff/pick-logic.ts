import { categoryGroup } from "@/components/category-nav";
import { CATEGORIES, type Category } from "@/lib/types";
import { matchesSearch } from "./queries";

interface Pickable {
  category: string;
  /** Everything staff may type to find it, in small letters (searchTextOf). */
  search: string;
}

/** The category buttons: only categories that have items, in the usual order. */
export function pickCounts(items: readonly Pickable[]): { category: Category; count: number }[] {
  return CATEGORIES.map((category) => ({ category, count: items.filter((item) => item.category === category).length })).filter(
    ({ count }) => count > 0
  );
}

export function pickFilter<T extends Pickable>(items: readonly T[], category: string | null, query: string): T[] {
  const words = query.trim();
  return items.filter((item) => (!category || item.category === category) && (!words || matchesSearch([item.search], words)));
}

/** Name, colour, place, brand, student ID of the reporter, slot and reference; "F-0026" also as "f26". */
export function searchTextOf(item: {
  refNo: string;
  title: string;
  category: string;
  colours: readonly string[] | null;
  brand: string | null;
  description: string | null;
  place: string;
  reporter: string | null;
  slot: string | null;
}): string {
  const group = (CATEGORIES as readonly string[]).includes(item.category) ? categoryGroup(item.category as Category) : item.category;
  return [
    item.refNo,
    item.refNo.replace(/-0*/, ""),
    item.title,
    group,
    ...(item.colours ?? []),
    item.brand,
    item.description,
    item.place,
    item.reporter,
    item.slot,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}
