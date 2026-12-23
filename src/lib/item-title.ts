import { formatItemTitle } from "@/lib/format";

export interface TitledItem {
  category: string;
  itemName?: string | null;
  colours?: readonly string[] | null;
}

/** "Black wallet", and for the category other its own name: "Black laptop charger". */
export function itemTitle({ category, itemName, colours }: TitledItem): string {
  const name = category === "other" ? itemName?.trim() : "";
  if (!name) return formatItemTitle(colours ?? [], category);
  const inName = name.toLowerCase().split(/\s+/);
  const title = formatItemTitle((colours ?? []).filter((colour) => !inName.includes(colour.toLowerCase())), category);
  const whole = title.replace(/item$/i, () => name);
  return whole.charAt(0).toUpperCase() + whole.slice(1);
}
