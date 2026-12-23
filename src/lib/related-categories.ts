import { CATEGORIES, type Category } from "./types";

const GROUPS: readonly (readonly Category[])[] = [
  ["wallet", "card"],
  ["phone", "earphones", "laptop", "watch", "electronics"],
  ["glasses", "watch", "jewellery"],
  ["bag", "clothing", "shoes"],
  ["bottle", "mug"],
  ["stationery", "other"],
];

function buildMap(): Readonly<Record<Category, readonly Category[]>> {
  const map = {} as Record<Category, Category[]>;
  for (const category of CATEGORIES) map[category] = [];
  for (const group of GROUPS) {
    for (const category of group) {
      for (const peer of group) {
        if (peer !== category && !map[category].includes(peer)) {
          map[category].push(peer);
        }
      }
    }
  }
  return map;
}

/** Related categories for each Category, used to order "Which item is it?" on a lost report. */
export const RELATED_CATEGORIES: Readonly<Record<Category, readonly Category[]>> = buildMap();

/** Categories related to `category` (never including `category` itself); empty for keys, umbrella, or unknown. */
export function relatedCategories(category: string): readonly Category[] {
  return Object.hasOwn(RELATED_CATEGORIES, category) ? RELATED_CATEGORIES[category as Category] : [];
}
