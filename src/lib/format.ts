import { SENSITIVE, type Category } from "@/lib/types";

const KL_TIMEZONE = "Asia/Kuala_Lumpur";

const DATE_SHORT = new Intl.DateTimeFormat("en-GB", {
  timeZone: KL_TIMEZONE,
  day: "numeric",
  month: "short",
});

const DATE_WITH_YEAR = new Intl.DateTimeFormat("en-GB", {
  timeZone: KL_TIMEZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Format a YYYY-MM-DD date string, ISO timestamp, or Date in Asia/Kuala_Lumpur.
 * Example: "20 Dec" (or "20 Dec 2026" when includeYear is true).
 */
export function formatDate(
  input: string | Date,
  options?: { includeYear?: boolean }
): string {
  if (!input) return "";

  let date: Date;
  if (input instanceof Date) {
    date = input;
  } else {
    const trimmed = input.trim();
    const match = DATE_ONLY_RE.exec(trimmed);
    if (match) {
      // Anchor date-only strings at 12:00 UTC so timezone offsets never shift the calendar day.
      date = new Date(
        Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
      );
    } else {
      date = new Date(trimmed);
    }
  }

  if (Number.isNaN(date.getTime())) return "";
  return (options?.includeYear ? DATE_WITH_YEAR : DATE_SHORT).format(date);
}

function capitalise(word: string): string {
  if (!word) return "";
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

export function formatCategory(category: Category | string): string {
  return capitalise(category.trim());
}

export function isSensitiveCategory(category: string): boolean {
  return (SENSITIVE as readonly string[]).includes(category);
}

/**
 * Build a plain item title from colours and category, e.g. "Black wallet".
 * The category "other" reads as "item".
 */
export function formatItemTitle(
  colours: readonly string[],
  category: Category | string
): string {
  const cleanColours = colours
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  const word = category.trim().toLowerCase();
  const cat = word === "other" ? "item" : word;

  if (cleanColours.length === 0) {
    return capitalise(cat);
  }

  const first = capitalise(cleanColours[0]);
  if (cleanColours.length === 1) {
    return `${first} ${cat}`;
  }
  return `${[first, ...cleanColours.slice(1, -1)].join(", ")} and ${cleanColours.at(-1)} ${cat}`;
}

export interface ItemSummaryInput {
  colours: readonly string[];
  category: Category | string;
  foundPlace: string;
  foundOn: string | Date;
}

/**
 * Build the single-line summary used for sensitive items (and compact item lists),
 * e.g. "Black wallet, found at Library, 20 Dec".
 */
export function formatItemSummary(item: ItemSummaryInput): string {
  const parts: string[] = [formatItemTitle(item.colours, item.category)];
  const place = item.foundPlace.trim();
  if (place) {
    parts.push(`found at ${place}`);
  }
  const dateText = formatDate(item.foundOn);
  if (dateText) {
    parts.push(dateText);
  }
  return parts.join(", ");
}
