import { type Building, buildingOf, isRoomCode, PLACE_NAMES, splitPlace } from "../places";

/** A room, or a spot without walls (then there is no `d`). `w` and `h` are the free space for its label around x and y. */
export interface Room {
  label: string;
  /** Only when the name in places.ts is not made of the label, the level and the building. */
  place?: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  d?: string;
}
/** All shapes are SVG paths in the box 0 0 w h. */
export interface Floor {
  id: string;
  w: number;
  h: number;
  outline: string;
  other: string;
  voids: string;
  stairs: string;
  toilets: string;
  rooms: Room[];
}
/** `aside`: a block with floors of its own, so its name is in the text of a place. */
export interface Part {
  name: string;
  aside?: boolean;
  floors: Floor[];
}

/** The plans of one building. Each is its own file, so a page loads only the building that is opened. */
export async function loadParts(building: Building): Promise<Part[]> {
  switch (building) {
    case "University": return (await import("./university")).PARTS;
    case "College": return (await import("./college")).PARTS;
    case "Faculty of Engineering & Technology": return (await import("./faculty")).PARTS;
    case "Sunway Square": return (await import("./sunway-square")).PARTS;
    default: return [];
  }
}

/** "Level 2", "Basement 1", "Mezzanine": the words of places.ts. */
export function levelName(id: string): string {
  return id === "M" ? "Mezzanine" : /^B\d$/.test(id) ? `Basement ${id[1]}` : `Level ${id}`;
}

const KNOWN = new Set(PLACE_NAMES);
const fullText = (label: string, building: Building, part: Part, floor: Floor) =>
  [label, levelName(floor.id), ...(part.aside ? [part.name] : []), building].join(", ");

/** The text that is saved for a room: the one of places.ts when it is there. */
export function placeOf(building: Building, part: Part, floor: Floor, room: Room): string {
  if (room.place) return room.place;
  const level = levelName(floor.id);
  const inBuilding = `${room.label}, ${building}`;
  const known = [`${room.label}, ${level}, ${building}`, `${room.label}, ${level}`, inBuilding].find((name) => KNOWN.has(name));
  return known ?? (isRoomCode(room.label) ? inBuilding : fullText(room.label, building, part, floor));
}

export const toiletOf = (building: Building, part: Part, floor: Floor) => fullText("Toilet", building, part, floor);

/** The text for a person who knows only the level, or only the building. */
export const notSureRoom = (building: Building, part: Part, floor: Floor) =>
  [levelName(floor.id), ...(part.aside ? [part.name] : []), building, "room not sure"].join(", ");
export const notSureLevel = (building: Building) =>
  building === "Outside and other" ? "Outside, not sure where" : `${building}, level not sure`;

const CODE = /^[A-Z]{1,3}(-[A-Z\d]+)+(?=,|$)/;
/** Names by name and number (Biology 1, 2, 10), and after them the room codes. */
export const byPlace = (a: string, b: string) =>
  Number(CODE.test(a)) - Number(CODE.test(b)) || a.localeCompare(b, "en", { numeric: true });

const placesOn = (building: Building, part: Part, floor: Floor) => floor.rooms.map((room) => placeOf(building, part, floor, room));

/** The known places of a building that are on none of its plans. */
export function otherPlaces(building: Building, parts: Part[]): string[] {
  const shown = new Set(parts.flatMap((part) => part.floors.flatMap((floor) => placesOn(building, part, floor))));
  return PLACE_NAMES.filter((name) => buildingOf(name) === building && !shown.has(name));
}

/** The place in a saved text, without what was typed behind it. The plans know more places than places.ts. */
export function savedPlace(building: Building, parts: Part[], value: string): string {
  const drawn = parts.flatMap((part) =>
    part.floors.flatMap((floor) => [
      ...placesOn(building, part, floor),
      toiletOf(building, part, floor),
      notSureRoom(building, part, floor),
    ])
  );
  return [...drawn, notSureLevel(building)].find((place) => `${value.trim()}, `.startsWith(`${place}, `)) ?? splitPlace(value).place;
}

/** Where a saved place is on the plans, or null. */
export function findPlace(building: Building, parts: Part[], value: string): { part: Part; floor: Floor } | null {
  const place = savedPlace(building, parts, value);
  for (const part of parts) {
    for (const floor of part.floors) {
      if ([toiletOf, notSureRoom].some((text) => text(building, part, floor) === place) || placesOn(building, part, floor).includes(place)) return { part, floor };
    }
  }
  return null;
}
