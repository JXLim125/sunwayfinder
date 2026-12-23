import { formatCategory, formatDate } from "@/lib/format";
import { itemTitle } from "@/lib/item-title";

type Cell = string | number | null;

// A program for tables reads these at the start of a cell as a formula, also after a space and in full width.
const FORMULA = /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/;

function cell(value: Cell): string {
  let text = String(value ?? "");
  if (typeof value === "string" && FORMULA.test(value)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The mark at the start tells Excel that the file is UTF-8. */
export function toCsv(rows: Cell[][]): string {
  return "\uFEFF" + rows.map((row) => `${row.map(cell).join(",")}\r\n`).join("");
}

export interface CsvItem {
  ref_no: string;
  category: string;
  item_name: string | null;
  colours: string[] | null;
  brand: string | null;
  description: string | null;
  found_place: string;
  found_on: string;
  status: string;
  /** The label of its slot or box. */
  place: string;
  received_at: string | null;
  created_at: string;
  cash: number | null;
  returned_at: string | null;
}

const HEAD = [
  "Ref", "Item", "Category", "Colours", "Brand", "Description", "Found at", "Found on", "Status", "Slot or box",
  "Cash (RM)", "Reported on", "Received on", "Given back on",
];

/** Without photos, and without the name and ID of the person who took it. */
export function itemsCsv(items: CsvItem[]): string {
  const day = (date: string | null) => (date ? formatDate(date, { includeYear: true }) : null);
  return toCsv([
    HEAD,
    ...items.map((item) => [
      item.ref_no,
      itemTitle({ category: item.category, itemName: item.item_name, colours: item.colours }),
      formatCategory(item.category),
      (item.colours ?? []).join(", "),
      item.brand,
      item.description,
      item.found_place,
      day(item.found_on),
      formatCategory(item.status),
      item.place,
      item.cash === null ? null : item.cash.toFixed(2),
      day(item.created_at),
      day(item.received_at),
      day(item.returned_at),
    ]),
  ]);
}
