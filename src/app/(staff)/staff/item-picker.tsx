"use client";

import { usePathname } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import { calmClose } from "@/app/(public)/glide";
import { CategoryIcon } from "@/components/category-icon";
import { categoryGroup } from "@/components/category-nav";
import { ChipRow } from "@/components/chip-row";
import { ItemPhoto, type ItemPhotoProps } from "@/components/item-photo";
import { OneLine } from "@/components/one-line";
import { comesBack } from "@/components/staff-back";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { pickCounts, pickFilter } from "./pick-logic";

export interface PickItem {
  id: string;
  refNo: string;
  title: string;
  category: string;
  photo: string | null;
  photoState: ItemPhotoProps["state"];
  /** Where, when and in which slot or box. */
  lines: string[];
  /** What staff compare: brand and description. */
  details: string;
  /** What a search looks in (searchTextOf). */
  search: string;
}

export function ItemCard({ item, first, children }: { item: Omit<PickItem, "search">; first?: boolean; children?: ReactNode }) {
  return (
    <article className="cand" aria-label={`${item.refNo} ${item.title}`}>
      <ItemPhoto src={item.photo} alt={item.title} category={item.category} state={item.photoState} first={first} />
      <div className="wrap-anywhere">
        <h3>{item.title}</h3>
        <p className="mut code">{item.refNo}</p>
        {item.lines.map((line) => (
          <p key={line}>
            <OneLine>{line}</OneLine>
          </p>
        ))}
        {item.details && <p className="mut">{item.details}</p>}
      </div>
      {children}
    </article>
  );
}

interface Search {
  category: string | null;
  query: string;
}
const NO_SEARCH: Search = { category: null, query: "" };

/** Only after a way back. A new visit starts empty. */
function keptSearch(key: string): Search {
  if (!comesBack()) return NO_SEARCH;
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null") ?? NO_SEARCH;
  } catch {
    return NO_SEARCH;
  }
}

const count = (n: number) => `${n} ${n === 1 ? "item" : "items"}`;

/**
 * "Which item is it?": category buttons, one search and a list that scrolls in its box. Without `action` the button
 * "Correct item" opens the item, where it is received.
 */
export function ItemPicker({ items, action }: { items: PickItem[]; action?: (item: PickItem) => ReactNode }) {
  const key = `staff-pick:${usePathname()}`; // in this tab only
  const [search, setSearch] = useState(() => keptSearch(key));
  const { category, query } = search;
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(search));
    } catch {}
  }, [key, search]);
  const listId = useId();
  const shown = pickFilter(items, category, query);
  const chips = [{ category: null, count: items.length }, ...pickCounts(items)];

  function find(part: Partial<Search>) {
    calmClose(() => setSearch({ ...search, ...part }));
  }

  return (
    <div className="pick">
      <Field
        label="Search"
        hint="Name, colour, place, brand, student ID or reference"
        type="search"
        name="find"
        value={query}
        // The clear button of the field empties it with an input event, so this sees that too.
        onChange={(event) => find({ query: event.target.value })}
        autoComplete="off"
        spellCheck={false}
        aria-controls={listId}
      />
      <ChipRow label="Categories" chosen={category}>
        {chips.map((chip) => (
          <button
            key={chip.category ?? "all"}
            type="button"
            aria-pressed={chip.category === category}
            aria-controls={listId}
            onClick={() => find({ category: chip.category })}
          >
            {chip.category && <CategoryIcon category={chip.category} size={20} />}
            {chip.category ? categoryGroup(chip.category) : "All"}
            <b>{chip.count}</b>
          </button>
        ))}
      </ChipRow>
      <p className="mut pick-n" role="status">
        {shown.length === items.length ? count(items.length) : `${shown.length} of ${count(items.length)}`}
      </p>
      <div id={listId} className="cands pick-list" role="region" aria-label="Items" tabIndex={0}>
        {shown.map((item, index) => (
          <ItemCard key={item.id} item={item} first={index < 4}>
            {action ? (
              action(item)
            ) : (
              <Button href={`/staff/items/${item.id}?receive=1`} variant="secondary" aria-label={`Correct item: ${item.refNo}`}>
                Correct item
              </Button>
            )}
          </ItemCard>
        ))}
        {shown.length === 0 && <p className="mut">{category ? "No item fits. Try fewer words, or press All." : "No item fits. Try fewer words."}</p>}
      </div>
    </div>
  );
}
