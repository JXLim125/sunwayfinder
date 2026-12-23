import type { Building } from "../places";

/** The campus from above, north is up. Drawn from the outlines of the ground floors, in one scale. */
export const CAMPUS = { w: 548, h: 1000 };

/** `x` and `y` are the middle of the name. The round building and the EB block belong to the College. */
export const CAMPUS_BUILDINGS: { building: Building; x: number; y: number; d: string }[] = [
  { building: "Faculty of Engineering & Technology", x: 186, y: 72, d: "M426 9h-59v18h6v35h8v15h-8v36h17v10h11v7h-34v20l-7 19l-8 1l-9 26h-4v9h9l32 11h7l17 -54h18v-9h8v-40h-4v-35h4v-16h-4z" },
  { building: "College", x: 134, y: 212, d: "M21 157v112h140v50h-58v7h-21v-9h-61v45l-12 2v55h246v-56h-11v-37h-65v-12h76v-59h-11v-98zM289 175v82h-23v4h23v20h6l1 1h27v-17h43v-8h-49v-21h21v-61zM254 283v39h39v30h-11v7h13v4l-3 8v10l2 7l3 7l7 7l9 4l7 -1l6 -3l4 -4h3v31h4l6 -3v-26l15 2l9 -3l8 -7l5 -9v-8l-1 -7l-3 -5v-4h4v-46h5v-42h-63v12z" },
  { building: "University", x: 125, y: 545, d: "M18 461v95h24v19h-10v8h-14v51h68v-22h90l5 7l11 1l7 -4l3 -8h14v-69h17v-53h-17v-21h-38v6h-8v6h-108v9h-25v-7h-5v-18z" },
  { building: "Sunway Square", x: 410, y: 812, d: "M218 747v27l-13 8l-4 10v13l6 11l13 8h30l177 162l9 3h12l9 -7l73 -37v-210h-9l-13 7h-281z" },
];
