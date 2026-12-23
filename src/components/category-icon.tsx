import { CATEGORIES } from "@/lib/types";
import { Icon } from "./icon";

/** The icon of a category. A name that is not in the list gets the one of "other". */
export function CategoryIcon({ category, size, className }: { category: string; size?: number; className?: string }) {
  const known = CATEGORIES.find((name) => name === category) ?? "other";
  return <Icon name={known} size={size} className={className} />;
}
