import { COLOURS } from "@/lib/types";

/** The 16 quick buttons. Any other colour can be typed, and is matched with the nearest of these. */
export const BASIC_COLOURS = COLOURS;
export type BasicColour = (typeof COLOURS)[number];

export const MAX_COLOUR_LENGTH = 30;

const SWATCHES: Record<BasicColour, string> = {
  black: "#1D1B18",
  white: "#FFFFFF",
  grey: "#9A968C",
  silver: "#D5DADC",
  red: "#D8432B",
  pink: "#F4A9B4",
  orange: "#F28A3C",
  yellow: "#F8C644",
  green: "#3F8359",
  blue: "#4A83BB",
  navy: "#1F3358",
  purple: "#8468B6",
  brown: "#8C5930",
  beige: "#E6D5B4",
  clear: "#EEF5F8",
  gold: "#C99A2E",
};

// Other names in English, Malay and Chinese. Of several words the last known one counts, so only pairs that would
// go wrong are listed ("dark blue" is navy). A name with # has its own swatch.
const OTHER_NAMES: Record<BasicColour, string> = {
  black: "ebony, jet, onyx, hitam, 黑",
  white: "ivory#FBF7EA, snow, pearl, whitish, putih, 白",
  grey: "gray, charcoal#45464A, slate, ash, graphite, gunmetal, kelabu, 灰",
  silver: "chrome, steel, metallic, platinum, titanium, aluminium, aluminum, perak, 银",
  red: "maroon#7B2430, burgundy#6B1F33, crimson, scarlet, ruby, cherry, wine, brick, reddish, merah, 红",
  pink: "magenta#C8398F, fuchsia#C8398F, salmon, coral#F08070, rose, peach#F8C3A4, blush, merah jambu, 粉, 粉红",
  orange: "amber, tangerine, apricot, oren, jingga, 橙, 橘",
  yellow: "mustard#D3A52B, lemon, kuning, 黄",
  green: "olive#76773A, lime#A9CC3F, emerald, jade, mint#A9DCC3, khaki green, army, hijau, 绿",
  blue: "turquoise#3FB3B0, teal#2B7F86, cyan, aqua, azure, cobalt, sky, denim, indigo, bluish, biru, 蓝",
  navy: "navy blue, dark blue, deep blue, midnight blue, midnight, biru tua, biru gelap, biru laut, 深蓝, 藏青",
  purple: "violet, lavender#BFAEE0, lilac#C5AEDC, plum#6E3A66, mauve, purplish, ungu, 紫",
  brown: "bronze, copper#B0693C, chocolate, coffee, mocha, chestnut, camel, wooden, wood, coklat, cokelat, 棕, 褐, 咖啡",
  beige: "cream#F5EBD0, khaki#B7A57A, tan#C9A578, sand, nude, champagne, krim, 米, 米白",
  clear: "transparent, see through, translucent, colourless, colorless, lutsinar, jernih, 透明",
  gold: "golden, emas, 金",
};

const NAMES = new Map<string, { basic: BasicColour; swatch: string }>();
for (const basic of BASIC_COLOURS) {
  NAMES.set(basic, { basic, swatch: SWATCHES[basic] });
  for (const entry of OTHER_NAMES[basic].split(", ")) {
    const [name, hex] = entry.split("#");
    NAMES.set(name, { basic, swatch: hex ? `#${hex}` : SWATCHES[basic] });
  }
}

/** What is saved for a typed colour: small letters, spaces and hyphens in any language. Null: not a colour name. */
export function cleanColour(text: string): string | null {
  if (/[\p{N}#]/u.test(text)) return null; // a code such as #fff
  const clean = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M} -]+/gu, " ")
    .replace(/ +/g, " ")
    .trim();
  return /\p{L}/u.test(clean) && Array.from(clean).length <= MAX_COLOUR_LENGTH ? clean : null;
}

function lookUp(text: string) {
  const words = (cleanColour(text) ?? "").split(/[ -]+/).map((word) => word.replace(/色$/, ""));
  const whole = NAMES.get(words.join(" "));
  if (whole) return { ...whole, exact: true };
  for (const word of words.reverse()) {
    // "greenish" is green, and the last sign of a Chinese name is the colour.
    const found = NAMES.get(word) ?? NAMES.get(word.replace(/ish$/, "")) ?? (/\p{Script=Han}$/u.test(word) ? NAMES.get(word.slice(-1)) : undefined);
    if (found) return { ...found, exact: false };
  }
  return null;
}

/** The nearest of the 16 basic colours, for matching. Null for "rainbow" and for unknown words. */
export function basicColourOf(text: string): BasicColour | null {
  return lookUp(text)?.basic ?? null;
}

/** A colour to paint a dot with, or null when nobody can say. */
export function swatchOf(text: string): string | null {
  const found = lookUp(text);
  return found && (found.exact ? found.swatch : SWATCHES[found.basic]);
}
