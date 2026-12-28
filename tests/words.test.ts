import assert from "node:assert/strict";
import { test } from "node:test";
import { basicColourOf, cleanColour, swatchOf } from "@/lib/colours";
import { buildingOf, isRoomCode, joinPlace, needsRoom, PLACE_NAMES, splitPlace, suggestPlaces, tidyPlace } from "@/lib/places";
import { relatedCategories } from "@/lib/related-categories";
import { CATEGORIES, COLOURS } from "@/lib/types";

test("a typed colour is saved in small letters with single spaces, and a colour code is refused", () => {
  assert.equal(cleanColour("  Dark   BLUE!! "), "dark blue");
  for (const text of ["#fff", "123", "", "  - ", "a".repeat(31)]) assert.equal(cleanColour(text), null, text);
});

test("each basic colour and its names in Malay and Chinese give the same basic colour", () => {
  for (const colour of COLOURS) assert.equal(basicColourOf(colour), colour);
  for (const [text, basic] of [["gray", "grey"], ["Hitam", "black"], ["merah jambu", "pink"], ["深蓝色", "navy"], ["maroon", "red"]]) {
    assert.equal(basicColourOf(text), basic, text);
  }
});

test("a colour of several words is read by its last known word, and -ish is understood", () => {
  for (const [text, basic] of [["Dark-Blue", "navy"], ["light green", "green"], ["greenish", "green"], ["blue with stripes", "blue"], ["greyish blue", "blue"]]) {
    assert.equal(basicColourOf(text), basic, text);
  }
  assert.equal(basicColourOf("rainbow"), null);
  assert.equal(swatchOf("rainbow"), null);
  assert.notEqual(swatchOf("maroon"), swatchOf("red"));
});

test("a room code is understood with small letters, spaces or no hyphen", () => {
  for (const typed of ["UW-2-5", "uw 2 5", "UW2-5", "Room uw-2-5", "UW-2-5, University"]) {
    assert.equal(tidyPlace(typed), "UW-2-5, University", typed);
    assert.equal(isRoomCode(typed), true, typed);
  }
});

test("a code with one more digit or part is another room", () => {
  assert.equal(tidyPlace("UW-2-51"), "UW-2-51, University");
  assert.equal(tidyPlace("NW-4-2a"), "NW-4-2A, College");
  assert.equal(tidyPlace("eb 1f 1"), "EB-1F-01, College");
  assert.equal(isRoomCode("Library"), false);
});

test("a place typed without accents, capitals or level is written as in the list", () => {
  assert.equal(tidyPlace("cafe le cordon bleu"), "Café Le Cordon Bleu, University");
  assert.equal(tidyPlace("security office, level g"), "Security office, Level G");
  assert.equal(tidyPlace("  my friend's car  "), "my friend's car");
});

test("every suggested place stays as it is when it is saved, with and without a spot", () => {
  for (const name of PLACE_NAMES) {
    assert.equal(tidyPlace(name), name);
    assert.deepEqual(splitPlace(joinPlace(name, "near the door")), { place: name, room: "near the door" }, name);
  }
});

test("a place that is in several buildings asks for the room", () => {
  assert.equal(needsRoom(" toilet "), true);
  assert.equal(needsRoom("Library, Level G"), false);
  assert.deepEqual(splitPlace("Classroom 3-12"), { place: "Classroom 3-12", room: "" });
});

test("the building comes from its written name, else from the code or the place", () => {
  assert.equal(buildingOf("Library, Sunway Square"), "Sunway Square");
  assert.equal(buildingOf("nw 4 2"), "College");
  assert.equal(buildingOf("Canopy Walk"), "Outside and other");
  assert.equal(buildingOf("Toilet"), null);
});

test("suggestions match the start of a word, also inside SunGym, and nothing for no text", () => {
  assert.ok(suggestPlaces("gym").includes("SunGym"));
  assert.ok(suggestPlaces("uw25").includes("UW-2-5, University"));
  assert.ok(suggestPlaces("theatre lecture").every((name) => /Lecture Theatre/.test(name)));
  assert.equal(suggestPlaces("lib", 2).length, 2);
  assert.deepEqual(suggestPlaces(" - "), []);
});

test("related categories go both ways and never name the category itself", () => {
  for (const category of CATEGORIES) {
    for (const other of relatedCategories(category)) {
      assert.notEqual(other, category);
      assert.ok(relatedCategories(other).includes(category), `${other} and ${category}`);
    }
  }
  assert.ok(relatedCategories("wallet").includes("card"));
  for (const none of ["keys", "umbrella", "toString", "nothing"]) assert.deepEqual(relatedCategories(none), [], none);
});
