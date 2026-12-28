import assert from "node:assert/strict";
import { test } from "node:test";
import { toMatch, type ShortlistItem } from "@/lib/ai/to-match";
import { formatItemSummary } from "@/lib/format";
import { itemTitle } from "@/lib/item-title";
import type { Category } from "@/lib/types";

const BRAND = "Zebrano";

// Written out here: a loop over the lists of src would not notice a category that was taken out of them.
const SENSITIVE: Category[] = ["wallet", "card", "phone", "keys", "laptop"];
const DETAILS_PRIVATE: Category[] = [...SENSITIVE, "earphones", "watch", "jewellery", "electronics"];

const stored = (category: Category, more: Partial<ShortlistItem> = {}): ShortlistItem => ({
  id: "1",
  ref_no: "F-1",
  category,
  sensitive: SENSITIVE.includes(category),
  colours: ["black"],
  brand: BRAND,
  found_place: "Library, Level G",
  found_on: "2026-12-20",
  photo_status: "approved",
  ...more,
});

test("the title of a private item is colour and category only, also when a name is stored", () => {
  for (const category of DETAILS_PRIVATE) {
    assert.equal(itemTitle({ category, itemName: `${BRAND} of Alex`, colours: ["black"] }), `Black ${category}`);
  }
});

test("an item of the category other is titled with its own name, and a colour is not said twice", () => {
  assert.equal(itemTitle({ category: "other", itemName: "laptop charger", colours: ["black"] }), "Black laptop charger");
  assert.equal(itemTitle({ category: "other", itemName: "black cable", colours: ["black"] }), "Black cable");
  assert.equal(itemTitle({ category: "other", colours: [] }), "Item");
});

test("a one-line summary holds colour, category, place and date", () => {
  assert.equal(
    formatItemSummary({ category: "wallet", colours: ["black"], foundPlace: "Library", foundOn: "2026-12-20" }),
    "Black wallet, found at Library, 20 Dec",
  );
});

test("a possible match of a private item shows no brand, neither in the title nor in the reason", () => {
  for (const category of DETAILS_PRIVATE) {
    const match = toMatch(stored(category), `Same ${BRAND.toLowerCase()} logo on the front`);
    assert.ok(!JSON.stringify(match).toLowerCase().includes(BRAND.toLowerCase()), category);
  }
});

test("a sensitive item gets no reason of AI at all, also when its row does not say so", () => {
  for (const category of SENSITIVE) {
    assert.equal(toMatch(stored(category, { sensitive: false }), "Same scratch on the corner").reason, null, category);
  }
});

test("one side that says private is enough: the row or the category", () => {
  const byRow = toMatch(stored("bag", { sensitive: true }), "Same strap");
  const byCategory = toMatch(stored("wallet", { sensitive: false }), "Same strap");
  for (const match of [byRow, byCategory]) {
    assert.equal(match.reason, null);
    assert.ok(!match.title.includes(BRAND));
  }
});

test("a reason with digits or quoted words is left out, because it can only come from writing", () => {
  for (const reason of ["Card ends in 4821", 'The tag says "Alex"', "The tag says “Alex”"]) {
    assert.equal(toMatch(stored("bag"), reason).reason, null, reason);
  }
  assert.equal(toMatch(stored("bag"), "Same strap and pocket").reason, "Same strap and pocket");
});

test("without an approved photo there is no photo address and no reason", () => {
  for (const photo_status of ["pending", "hidden", "none"]) {
    const match = toMatch(stored("bag", { photo_status }), "Same strap");
    assert.equal(match.photoUrl, null);
    assert.equal(match.reason, null);
    assert.equal(match.photoState, photo_status === "none" ? "none" : "private");
  }
});

test("an ordinary item does show its brand", () => {
  assert.equal(toMatch(stored("bag")).title, `Black ${BRAND} bag`);
});
