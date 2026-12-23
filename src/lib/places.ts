/** Where a page sends people to security. */
export const SECURITY_OFFICE = "Security office, Level G, South building, beside Admissions";

export const BUILDINGS = [
  "University", "College", "Faculty of Engineering & Technology", "Sunway Square", "Outside and other",
] as const;
export type Building = (typeof BUILDINGS)[number];

// `short`: from Sunway's Campus Tour Guide of July 2026. `rooms` and `codes`: read from a video of the campus app
// map (21 December 2026), and saved with their building: "UW-2-5, University".
const CAMPUS: Record<Building, { short?: readonly string[]; rooms?: readonly string[]; codes?: string }> = {
  University: {
    short: [
      "University foyer, Level G", "Library, Level G", "Library, Basement 1", "Library, Mezzanine",
      "Career Hub, Level G", "iLabs and Makerspace, Level G", "Student Hub, Basement 1", "Art Gallery, Level 1",
      "IT labs, Level 2",
    ],
    rooms: [
      "Uni Lecture Theatre 1", "Uni Lecture Theatre 2", "Uni Lecture Theatre 3", "Uni Lecture Theatre 4",
      "Uni Lecture Theatre 5", "Uni Lecture Theatre 6", "Uni Lecture Theatre 7", "Uni Lecture Theatre 8", "JC 1",
      "JC 2", "JC 3", "Chancellor's Suite", "Function Room 2", "Function Room 3", "Film Shooting Studio", "Fresco",
      "Café Le Cordon Bleu", "Prayer Room (Female)", "Prayer Room (Male)", "Postgraduate Research Workspace",
      "Library Office", "Biosafety Lab", "H.O.M.E Lab", "Human Performance Lab", "Human Development Lab",
      "Cell Biology Lab", "Molecular Biology Lab", "Tissue Culture Lab 1", "Chemistry Lab", "DOC Recording Studio",
      "Demo Kitchen", "Cuisine Kitchen 1", "Cuisine Kitchen 2", "HALC 2", "Event Studio", "Hotel Suite",
      "Beverage Lab", "Main Kitchen", "ATHANOR", "RAIZ Dining+", "Design Studio 1", "Design Studio 2",
      "Design Studio 3", "MAC Lab 1 (Music)", "MAC Lab 2 (Film)", "Music Practice Rooms", "Screening Room",
      "Collaboratory", "Skill Lab 1", "Skill Lab 2", "Starbucks, Mezzanine",
    ],
    codes: `
      UC-3-3 UC-3-4 UC-3-6 UC-5-5 UC-5-6 UC-6-1 UC-6-2 UC-6-3 UC-6-4 UC-6-5 UC-6-6 UC-6-7 UC-6-8 UC-6-9
      UC-6-10 UC-7-7 UC-7-8 UC-7-9 UC-7-10 UC-7-11 UC-7-12 UC-7-13 UC-7-14 UC-7-15 UC-8-7 UC-8-8 UC-8-9
      UC-8-10 UC-8-11 UC-8-12 UC-8-13 UC-8-14 UE-2-12 UE-2-13 UE-2-14 UE-2-15 UE-2-16 UE-2-17 UW-2-1 UW-2-2
      UW-2-3 UW-2-4 UW-2-5 UW-2-6 UW-2-7 UW-2-8 UW-2-9 UW-2-10 UW-7-1 UW-7-2 UW-7-3 UW-7-4 UW-7-5 UW-7-6
      UW-8-1 UW-8-2 UW-8-3 UW-8-4 UW-8-5 UW-8-6 UW-10-6 UC-PL3-1 UC-PL3-2 UC-PL3-5 UC-PL3-6 UC-PL3-7 UC-PL3-8
    `,
  },
  College: {
    short: [
      "College foyer, Level G", "Security office, Level G", "Admissions, Level G",
      "Health and Safety office, Level G", "Registry, Level 1", "IT labs, Level 1", "IT Services, Level 2",
      "The Boulevard, Level G", "College cafeteria, Level G", "Student LIFE, Level G",
      "International Office, Level G", "Sunway Originals, Level G", "Campus Bookshop, Level G",
      "Photo Studio, Level G", "Financial Services, Level 1",
    ],
    rooms: [
      "College Lecture Theatre 1", "College Lecture Theatre 2", "College Lecture Theatre 3",
      "College Lecture Theatre 4", "College Lecture Theatre 6", "College Lecture Theatre 7",
      "College Lecture Theatre 8", "Auditorium 1", "Auditorium 2", "Auditorium 3", "Auditorium 4",
      "Auditorium 5", "Auditorium 6", "Auditorium 7", "Sir Jeffrey Cheah Hall", "Rooftop Theatre", "Brain Forest",
      "Madeleine Café", "Nightingale Bay", "Avenue of Achievements", "Student Centre", "Parcel Hub", "EduVibe Hub",
      "Media Lab", "SMILE Lab 1", "SMILE Lab 2", "Biology 1", "Biology 2", "Biology 3", "Biology 4", "Chemistry 1",
      "Chemistry 2", "Chemistry 3", "Chemistry 4", "Chemistry 5", "Physics 1", "Physics 2", "Physics 3", "Physics 4",
      "Capstone Studio", "Drama Room", "Music Room", "Prayer Room, Level 3, South building", "Hall 1", "Hall 2",
      "Hall 3", "Function Room 1", "Function Room 2", "Function Room 3", "Function Room 4", "Function Room 5",
      "The Observation Deck", "The Lounge", "Sunway Centre for Planetary Health",
      "Discussion Room 1", "Discussion Room 2", "Sewing Studio", "Sewing Studio 2", "Pattern Making Studio",
      "Fashion Design Studio 1", "Saint Honore, Level 4", "Bacchus, Level 5", "Apicius, Level 5", "Carême, Level 5",
      "Pellaprat, Level 5", "Julia Child, Level 5", "Espace André Cointreau, Level 5",
    ],
    codes: `
      EB-1F-01 EB-1F-02 EB-1F-04 EB-1F-05 EB-2F-01 EB-2F-02 EB-2F-03 EB-2F-04 EB-2F-05 EB-2F-06 NC-2-20
      NC-2-21 NC-2-22 NC-2-23 NC-2-24 NC-2-25 NC-2-26 NC-2-27 NC-2-28 NC-2-29 NC-2-30 NC-2-31 NC-2-32 NE-1-10
      NE-1-17 NE-1-18 NE-1-19 NE-1-20 NE-2-9 NE-2-10 NE-2-11 NE-2-12 NE-2-13 NE-2-14 NE-2-18 NE-2-19
      NE-3-3 NE-3-4 NE-3-5 NE-3-6 NE-3-7 NE-3-8 NE-3-9 NE-3-10 NE-3-11 NE-3-12 NE-3-13 NE-3-14 NE-3-15
      NE-3-16 NE-4-7 NE-4-8 NE-4-9 NE-4-10 NE-4-11 NE-4-12 NE-4-13 NE-4-14 NE-4-15 NE-4-16 NE-4-17
      NE-4-18 NE-5-2 NE-5-3 NE-5-4 NE-5-6 NE-5-7 NE-5-8 NE-5-9 NW-1-0 NW-1-0A NW-1-5 NW-1-6 NW-3-1 NW-3-2 NW-3-17
      NW-3-18 NW-3-19 NW-3-20 NW-3-21 NW-3-22 NW-3-23 NW-3-24 NW-3-25 NW-4-1 NW-4-2 NW-4-2A NW-4-2B NW-4-2C
      NW-4-2D NW-4-19 NW-4-20 NW-4-21 NW-4-22 SE-3-16 SE-4-8 SE-4-9 SE-4-10 SE-4-11 SE-4-12 SE-4-13 SE-4-14
      SE-4-15 SW-2-6 SW-2-7 SW-3-6 SW-3-7 SW-4-1 SW-4-2 SW-4-3 SW-4-4 SW-4-5 SW-4-6 SW-4-7 SW-4-16 SW-4-17
      SW-4-18 SW-4-19 SW-4-20 EB-GF-01 EB-GF-04 EB-GF-05 NE-LG-4 NE-LG-5 NE-TR1-11 NE-TR1-12
      NE-TR1-13 NE-TR1-14 NE-TR1-15 NE-TR1-16 NE-TR2-15 NE-TR2-16 NE-TR2-17 NE-TR5-5 NS-C2-1 NS-C2-2 NS-C2-3
      NS-C2-4 NS-C3-1 NS-C3-2 NS-C3-3 NW-CL2-1 NW-CL2-2 NW-CL2-3 NW-CL2-3A NW-CL2-4 NW-CL2-5 NW-CL2-6 NW-G-1
      NW-G-2 NW-G-3 NW-G-4 NW-G-6 NW-LG-1 NW-LG-2 NW-TR1-2 NW-TR1-3 NW-TR1-3A NW-TR1-3B NW-TR1-4 NW-TR1-7
      NW-TR1-8 NW-TR1-9 NW-TR1-9A NW-TR4-3 NW-TR4-4 NW-TR4-5 SE-G-5 SW-CL-1-1 SW-CL-1-2 SW-CL-1-3 SW-CL-1-4
      SW-CL-1-5 SW-CL-1-6 SW-CL-1-7 SW-CL-1-8 SW-CL-1-9 SW-G-1 SW-G-2
    `,
  },
  "Faculty of Engineering & Technology": {
    rooms: [
      "CSI 1", "CSI 2", "Advanced Computing Lab 1", "Advanced Computing Lab 2", "Networking Lab", "Roboverse Lab",
      "Home Lab", "Wireless Lab", "Geotechnical Lab", "Engineering Physics Lab", "Electronic Engineering Lab",
      "Environmental & Water Resources Lab", "Mechanical Workshop", "Solid Mechanics & Materials Lab",
      "Light Structures Lab", "Heavy Structural Lab", "Concrete & Highway Lab", "Carpentry Workshop",
      "Electrical Power Lab", "Renewable Energy Lab", "Engineering Project Lab", "Thinker Space", "Training Room",
      "The Zone, Level 2", "Architecture Studio 1", "Architecture Studio 2", "Architecture Studio 3",
      "Architecture Studio 4", "Surau, Basement 1",
    ],
    codes: `
      NX-2-1 NX-2-2 NX-2-3 NX-3-1 NX-3-2 NX-3-3 NX-3-4 NX-3-5 NX-3-6 NX-3-7 NX-4-1 NX-4-2 NX-4-3 NX-4-4 NX-4-5
      NX-4-6 NX-4-7 FET-1F-03 FET-1F-04 FET-1F-05
    `,
  },
  "Sunway Square": {
    rooms: [
      "The Library by BookXcess", "The Square Gallery", "Trading Room", "The Lounge, Level 2",
      "The Lounge, Level 3", "The Lounge, Level 5", "The Atrium", "Jeffrey Cheah Performing Arts Centre",
      "Recital Hall", "Q Exam Hall L5", "Q Exam Hall L6", "Q Lecture Theatre", "Experimental Theatre",
      "Q Practice Rooms", "Q Behavioural Labs", "Q Meeting Rooms", "Q Media Studio", "Q Collaboratory",
      "Q Postgraduate Co-Working", "Q Film Shooting Studio", "Q Foley Studio", "Q Project Studio 4-1",
      "Q Project Studio 4-2", "Q Project Studio 4-3", "Q Project Studio 4-4", "Q Project Studio 4-5",
      "Q Webcast Studio 4-2", "Q Webcast Studio 4-3", "Q Webcast Studio 4-4", "Q Webcast Studio 4-5",
      "Q Recording Studio 4-1", "Q Recording Studio 4-2", "Q Learning Labs, Level 6", "Q Design Studio 1", "Q Design Studio 2",
      "Q Design Studio 3", "Q Design Studio 4", "Q Design Studio 5", "Q Design Studio 6", "Q Drafting Studio",
      "Q Ceramic Studio", "Q Fabrication Workshop", "Q Studio Workshop", "Surau, Level 7",
    ],
    codes: `
      Q-3-5 Q-3-6 Q-3-7 Q-3-8 Q-3-9 Q-3-10 Q-4-2 Q-4-3 Q-4-4 Q-4-5 Q-4-6 Q-4-7 Q-5-3 Q-5-4 Q-5-5 Q-5-6 Q-5-7
      Q-5-8 Q-6-1 Q-6-2 Q-6-3 Q-6-5 Q-6-6 Q-6-7 Q-6-8 Q-6-9 Q-6-10 Q-6-11 Q-6-12 Q-6-15 Q-6-16 Q-6-18 Q-6-19
      Q-6-20 Q-6-21 Q-6-22 Q-6-23 Q-6-24 Q-6-25
    `,
  },
  "Outside and other": {
    short: [
      "Canopy Walk", "Sunway field and courts", "SunGym", "University Residence", "Graduate Centre",
      "Shuttle bus stop", "BRT station", "Main Gate", "Canopy Walk to Sunway Pyramid", "Canopy Walk to Monash Uni",
    ],
  },
};

/** These are in more than one building, so the room or spot must be given. */
const ANY_BUILDING = ["Classroom", "Lecture hall", "Toilet", "Corridor or stairs", "Lift", "Surau", "Car park"];

/** For a person who does not know the place. Without a building, so staff find it under "Outside and other". */
export const NOT_SURE_WHERE = "Not sure where";

/** What a room code starts with. */
const CODE_START: Record<string, Building> = {
  UW: "University", UE: "University", UC: "University",
  NW: "College", NE: "College", NS: "College", NC: "College", SW: "College", SE: "College", EB: "College",
  FET: "Faculty of Engineering & Technology", NX: "Faculty of Engineering & Technology", CSI: "Faculty of Engineering & Technology",
  Q: "Sunway Square",
};

interface Known {
  /** What is saved. */
  name: string;
  building: Building | null;
  isCode: boolean;
  start: RegExp;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Without accents and capitals, with the same length: "Café" and "cafe". */
const fold = (text: string) => text.normalize("NFC").replace(/[À-ɏ]/g, (c) => c.normalize("NFD")[0]).toLowerCase();

const nameStart = (name: string) =>
  new RegExp(`^${fold(name).split(", ").map(escape).join("[\\s,(]+")}\\)?(?!\\w)`);
// "uw 2 5", "UW2-5" and "EB-1F-1" are all fine. In "UW-2-51" and "UW-2-5-1" the code is another one.
const codeStart = (code: string) =>
  new RegExp(`^${fold(code).split("-").map((part) => part.replace(/^0(?=\d)/, "0?")).join("[\\s-]*")}(?![\\w]|-\\w)`);

const places: Known[] = [];
const codes: Known[] = [];
for (const building of BUILDINGS) {
  const { short = [], rooms = [], codes: list = "" } = CAMPUS[building];
  for (const name of [...short, ...rooms.map((room) => `${room}, ${building}`)]) {
    places.push({ name, building, isCode: false, start: nameStart(name) });
  }
  for (const code of list.trim().split(/\s+/).filter(Boolean)) {
    codes.push({ name: `${code}, ${building}`, building, isCode: true, start: codeStart(code) });
  }
}

/** Every place that a form suggests. */
export const PLACE_NAMES: readonly string[] = [...places, ...codes].map(({ name }) => name).concat(ANY_BUILDING);

// The names without level and building, because people often leave them out. The building is added only when
// one building has the name, and a level never is.
const shortNames = [...new Set([...ANY_BUILDING, "Cafeteria", ...places.map(({ name }) => name.split(",")[0])])].map(
  (short): Known => {
    const same = ANY_BUILDING.includes(short) ? [] : places.filter(({ name }) => name.split(",")[0] === short);
    const building = new Set(same.map((place) => place.building)).size === 1 ? same[0].building : null;
    const full = `${short}, ${building}`;
    return {
      name: same.some(({ name }) => name === full) && building ? full : short,
      building,
      isCode: false,
      start: nameStart(short),
    };
  }
);

// Longest first: "Library, Level G" before "Library".
const byLength = (a: Known, b: Known) => b.start.source.length - a.start.source.length;
const KNOWN = [...places, ...shortNames].sort(byLength);
codes.sort(byLength); // "NW-4-2A" before "NW-4-2"

const OTHER_CODE = new RegExp(
  `^(${Object.keys(CODE_START).join("|").toLowerCase()})[\\s-]*((?:cl-?|tr|pl|c|b)?\\d{1,2}[a-z]?|lg|gf|g)[\\s-]+(\\d{1,3}[a-z]?)(?!\\w|-\\w)`
);

/** Reads the place at the start of a text, or null. */
function readPlace(whole: string): (Omit<Known, "start"> & { rest: string }) | null {
  // "Room UW-2-5" is the same as "UW-2-5".
  const prefix = /^(?:class)?room\s+/i.exec(whole)?.[0] ?? "";
  const code = fold(whole.slice(prefix.length));

  let known = codes.find(({ start }) => start.test(code));
  if (!known) {
    const other = OTHER_CODE.exec(code);
    if (other) {
      const building = CODE_START[other[1].toUpperCase()];
      const name = `${other.slice(1).join("-").toUpperCase()}, ${building}`;
      known = { name, building, isCode: true, start: OTHER_CODE };
    }
  }
  const at = known ? prefix.length : 0;
  const text = known ? code : fold(whole);
  known ??= KNOWN.find(({ start }) => start.test(text));
  if (!known) return null;

  let rest = whole.slice(at + known.start.exec(text)![0].length);
  // The building of a code may be there already.
  if (known.isCode) rest = rest.replace(new RegExp(`^[\\s,(]*${escape(known.building!)}\\)?(?!\\w)`, "i"), "");
  return { name: known.name, building: known.building, isCode: known.isCode, rest };
}

export function needsRoom(place: string): boolean {
  return ANY_BUILDING.some((name) => name.toLowerCase() === place.trim().toLowerCase());
}

/** A room code is a room already, so no other room is asked for. */
export function isRoomCode(text: string): boolean {
  return readPlace(text.trim())?.isCode ?? false;
}

/** The one text that is saved: "Block A, Classroom 3-12". */
export function joinPlace(place: string, room: string): string {
  return [place.trim(), room.trim()].filter(Boolean).join(", ");
}

/** Cuts a text that starts with a known place or a room code. Any other text stays whole. */
export function splitPlace(text: string): { place: string; room: string } {
  const whole = text.trim();
  const read = readPlace(whole);
  if (!read) return { place: whole, room: "" };
  const room = read.rest.replace(/^\s*[,–-]?\s*/, "");
  // "Classroom 3-12" is one name: without a comma the number stays with it.
  if (room && needsRoom(read.name) && !/^\s*[,–-]/.test(read.rest)) return { place: whole, room: "" };
  return { place: read.name, room };
}

/** Writes a room code or a whole known name as it is in the list. Other text stays as typed. */
export function tidyPlace(text: string): string {
  const { place, room } = splitPlace(text);
  return !room || isRoomCode(text) ? joinPlace(place, room) : text.trim();
}

/** The building of a saved place, or null when the text does not say it. */
export function buildingOf(text: string): Building | null {
  // A building that is written out wins: "Library, Sunway Square".
  const named = BUILDINGS.find((name) => new RegExp(`(^|, )${escape(name)}(?=,|$)`, "i").test(text.trim()));
  return named ?? readPlace(text.trim())?.building ?? null;
}

// A capital inside a name starts a word too: "SunGym" is found by "gym".
const wordsIn = (name: string) =>
  `${fold(name)} ${fold(name.replace(/([a-z])(?=[A-Z])/g, "$1 "))}`.split(/[^a-z0-9]+/).filter(Boolean);
const SEARCH = PLACE_NAMES.map((name) => ({ name, words: wordsIn(name), key: fold(name).replace(/[^a-z0-9]/g, "") }));

/** At most `limit` places for what is typed so far: first those that start with it, then those where each typed word starts a word. */
export function suggestPlaces(typed: string, limit = 8): string[] {
  const text = fold(typed);
  const key = text.replace(/[^a-z0-9]/g, "");
  if (!key) return [];
  const words = text.split(/[^a-z0-9]+/).filter(Boolean);
  const starts = SEARCH.filter((place) => place.key.startsWith(key));
  const others = SEARCH.filter(
    (place) => !place.key.startsWith(key) && words.every((word) => place.words.some((other) => other.startsWith(word)))
  );
  return [...starts, ...others].slice(0, limit).map(({ name }) => name);
}
