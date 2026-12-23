export const CATEGORIES = [
  "wallet",
  "card",
  "phone",
  "keys",
  "laptop",
  "earphones",
  "glasses",
  "watch",
  "bag",
  "bottle",
  "mug",
  "clothing",
  "shoes",
  "electronics",
  "umbrella",
  "jewellery",
  "stationery",
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Private items: brand, description and AI reason stay with staff. */
export const SENSITIVE: readonly Category[] = [
  "wallet",
  "card",
  "phone",
  "keys",
  "laptop",
] as const;

/** The public sees photo, colour, place and date of these, but not brand or description: security compares them. */
export const DETAILS_PRIVATE: readonly Category[] = [
  ...SENSITIVE,
  "earphones",
  "watch",
  "jewellery",
  "electronics",
] as const;

/** Never a photo without a covered area. In version 1 never a photo at all, and the pages of version 1 use it for that. */
export const PHOTO_NEVER: readonly Category[] = ["card"] as const;

/** The quick buttons. At most 5 colours for each item, and any other colour can be typed (see colours.ts). */
export const COLOURS = [
  "black", "white", "grey", "silver", "red", "pink", "orange", "yellow",
  "green", "blue", "navy", "purple", "brown", "beige", "clear", "gold",
] as const;

/** One of COLOURS, or a typed one that `cleanColour` accepts. */
export type Colour = string;

export type Role = "member" | "security" | "admin";

export interface FormDraft {
  kind: "lost" | "found" | null; // null: the student did not say it
  category: Category;
  item_name: string | null; // only for the category other: "laptop charger"
  colours: Colour[];
  brand: string | null;
  place: string;
  date: string;
  date_given: boolean; // false: the text names no day, so `date` is today
  description: string;
  more_than_one_item: boolean; // the draft is about the first one
}

export interface Tags {
  category: Category;
  colours: Colour[];
  brand_or_text: string | null;
  features: string[];
}

/** `items.photo_note` of a photo that is shown blurred, because AI has not covered it. The database knows this word too. */
export const BLURRED = "blurred";

/** Fractions 0 to 1 of the photo. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  /** The corners of a bar that lies at an angle. Then the four values above are the area around it. */
  points?: [number, number][];
}

export interface PossibleMatch {
  itemId: string;
  refNo: string;
  category: Category;
  title: string;
  foundPlace: string;
  foundOn: string;
  photoUrl: string | null;
  photoState: "photo" | "none" | "private"; // for ItemPhoto
  reason: string | null;
}
