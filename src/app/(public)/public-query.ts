import { CATEGORIES, type Category } from "@/lib/types";

export interface PublicQuery {
  q: string;
  category: Category | null;
  page: number;
}

export const MAX_QUERY = 100;

export type RawSearchParams = Record<string, string | string[] | undefined>;

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function parsePublicSearchParams(raw: RawSearchParams): PublicQuery {
  const q = firstValue(raw.q).trim().slice(0, MAX_QUERY);
  const rawCategory = firstValue(raw.category).trim().toLowerCase();
  const category = isCategory(rawCategory) ? rawCategory : null;

  const rawPage = firstValue(raw.page).trim();
  const parsedPage = /^\d+$/.test(rawPage) ? Number.parseInt(rawPage, 10) : 1;
  const page = parsedPage >= 1 ? parsedPage : 1;

  return { q, category, page };
}

export function buildPublicUrl(query: PublicQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.category) params.set("category", query.category);
  if (query.page > 1) params.set("page", String(query.page));

  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}
