import type { ItemPhotoProps } from "@/components/item-photo";
import { itemTitle } from "@/lib/item-title";

/** One row of list_public_items() and public_item(). What is private is null there already. */
export interface PublicItem {
  id: string;
  ref_no: string;
  category: string;
  colours: string[];
  found_place: string;
  found_on: string;
  has_photo: boolean;
  photo_state: ItemPhotoProps["state"];
  item_name: string | null;
  brand: string | null;
  description: string | null;
}

export const titleOf = (item: PublicItem) =>
  itemTitle({ category: item.category, itemName: item.item_name, colours: item.colours });

/** What ItemPhoto needs. */
export const photoOf = (item: PublicItem): ItemPhotoProps => ({
  src: item.has_photo ? `/api/photo/${encodeURIComponent(item.id)}` : null,
  alt: titleOf(item),
  category: item.category,
  state: item.photo_state,
});
