import "server-only";
import { tidy } from "@/lib/ai/plain";
import { itemTitle } from "@/lib/item-title";
import { DETAILS_PRIVATE, SENSITIVE, type Category, type Colour, type PossibleMatch } from "@/lib/types";

/** One row of the database function shortlist_items, as far as it is used here. */
export interface ShortlistItem {
  id: string;
  ref_no: string;
  category: Category;
  item_name?: string | null;
  sensitive: boolean;
  colours: Colour[];
  brand: string | null;
  found_place: string;
  found_on: string;
  photo_status: string;
}

function publicReason(reason: string | undefined, brand: string | null): string | null {
  // Digits and quotes can only come from writing in the photo.
  if (!reason || /[\d"“”]/.test(reason)) return null;
  if (brand && reason.toLowerCase().includes(brand.toLowerCase())) return null;
  const line = tidy(reason, 1000);
  return (line.length > 140 ? `${line.slice(0, 139).replace(/\s+\S*$/, "")}…` : line) || null;
}

/** What a student may see of a stored item. `reason` is what the AI said about it, if it looked at the photo. */
export function toMatch(item: ShortlistItem, reason?: string): PossibleMatch {
  // Both the row and the category are asked, so that one wrong side cannot leak.
  const isPrivate = item.sensitive || SENSITIVE.includes(item.category);
  const showsBrand = !isPrivate && !DETAILS_PRIVATE.includes(item.category);
  const { category, item_name, colours, brand } = item;
  const noun = category === "other" ? item_name || "item" : category;
  const approved = item.photo_status === "approved";
  return {
    itemId: item.id,
    refNo: item.ref_no,
    category,
    title: itemTitle(
      brand && showsBrand ? { category: "other", itemName: `${brand} ${noun}`, colours } : { category, itemName: item_name, colours }
    ),
    foundPlace: item.found_place,
    foundOn: item.found_on,
    photoUrl: approved ? `/api/photo/${item.id}` : null,
    photoState: approved ? "photo" : item.photo_status === "none" ? "none" : "private",
    // The comparison used the original, which may show more than the approved copy.
    reason: approved && !isPrivate ? publicReason(reason, showsBrand ? null : brand) : null,
  };
}
