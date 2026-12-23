import Link from "@/components/link";
import { formatCategory } from "@/lib/format";
import { CATEGORIES, type Category } from "@/lib/types";
import { CategoryIcon } from "./category-icon";
import { ChipRow } from "./chip-row";

export interface CategoryNavProps {
  chosen: Category | null;
  /** The address for a category, null for "All". Keep the search and the filters in it, and leave the page out. */
  href: (category: Category | null) => string;
  /** With counts every button has a number. A category that is not in it has 0. */
  counts?: Partial<Record<Category | "all", number>>;
  categories?: readonly Category[];
}

// Each button names a group of items. A name that is not here is the same for one and for many.
const PLURAL: Partial<Record<Category, string>> = {
  wallet: "Wallets",
  card: "Cards",
  phone: "Phones",
  laptop: "Laptops",
  watch: "Watches",
  bag: "Bags",
  bottle: "Bottles",
  mug: "Mugs",
  umbrella: "Umbrellas",
};

/** The word on the button of a category. */
export const categoryGroup = (category: Category) => PLURAL[category] ?? formatCategory(category);

/** The row of category buttons above a list. Links, so they also work without JavaScript. */
export function CategoryNav({ chosen, href, counts, categories = CATEGORIES }: CategoryNavProps) {
  return (
    <ChipRow label="Categories" chosen={chosen}>
      {[null, ...categories].map((category) => (
        <Link key={category ?? "all"} href={href(category)} scroll={false} aria-current={category === chosen || undefined}>
          {category && <CategoryIcon category={category} size={20} />}
          {category ? categoryGroup(category) : "All"}
          {counts && <b>{counts[category ?? "all"] ?? 0}</b>}
        </Link>
      ))}
    </ChipRow>
  );
}
