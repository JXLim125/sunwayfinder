// One line drawing for each, 24 by 24.
const PATHS = {
  wallet: "M4 7.5V17a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2H5.5A1.5 1.5 0 0 1 4 6.5 1.5 1.5 0 0 1 5.5 5H16M20 12h-4a1.7 1.7 0 0 0 0 3.4h4",
  card: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 9.5h18M7 15h4",
  phone: "M7 5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2ZM11 18h2",
  keys: "M8 11a4 4 0 1 1 0 .1ZM10.8 13.2 4 20M6 18l2.4 2.2M8.4 15.6l2 2",
  laptop: "M5.5 5.5h13v9.5h-13ZM2.5 18.5h19",
  earphones: "M5 11c0-5 3-7 7-7s7 2 7 7v2c0 5-3 7-7 7s-7-2-7-7ZM5 11h14M11 14.5h2",
  glasses: "M3 15a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0ZM14 15a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0ZM10 14.4c1-1.2 3-1.2 4 0M3.2 14 5 7.5M20.8 14 19 7.5",
  watch: "M7 12a5 5 0 1 1 10 0 5 5 0 0 1-10 0ZM9 7.5 9.7 3h4.6l.7 4.5M9 16.5l.7 4.5h4.6l.7-4.5M12 9.8V12l1.5 1",
  bag: "M6 20a2 2 0 0 1-2-2v-7a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v7a2 2 0 0 1-2 2ZM9 5V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1M8 20v-5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v5M8 10h8",
  bottle: "M10 3h4v3h-4ZM10 6c0 2-2 2.5-2 5v8a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-8c0-2.5-2-3-2-5M8 12h8",
  mug: "M5 7h11v10a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3ZM16 10h2a2 2 0 0 1 2 2v1a2 2 0 0 1-2 2h-2",
  clothing: "M9 4 4 6.5 2.5 12l3.5 1v7h12v-7l3.5-1L20 6.5 15 4a3 3 0 0 1-6 0Z",
  shoes: "M3 17V8c2 1 4 .5 5-1 2 4 5 5.5 9 6 3 .4 4 1.5 4 4ZM3 17v2h18v-2M9.5 11l-1.5 1.5M12 12.8l-1.3 1.7",
  electronics: "M6 5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2ZM9 6.5h6V9H9ZM9.5 13v0M14.5 13v0M9.5 17v0M14.5 17v0",
  umbrella: "M3 13a9 9 0 0 1 18 0c-1.5-1.5-4-1.5-5.5 0-1.5-1.5-5-1.5-7 0-1.5-1.5-4-1.5-5.5 0ZM12 12v6.5a2 2 0 0 0 4 0M12 4V2.5",
  jewellery: "M6.5 15a5.5 5.5 0 1 1 11 0 5.5 5.5 0 0 1-11 0ZM9.5 9.8 8 6.5 10 4h4l2 2.5-1.5 3.3M8 6.5h8",
  stationery: "M4 20l1-4.5L16 4.5 19.5 8 8.5 19ZM13.5 7l3.5 3.5",
  other: "M4 8l8-4 8 4v8l-8 4-8-4ZM4 8l8 4 8-4M12 12v8",

  info: "M4 12a8 8 0 1 1 16 0 8 8 0 0 1-16 0ZM12 11.5V16M12 8v0",
  success: "M4 12a8 8 0 1 1 16 0 8 8 0 0 1-16 0ZM8.5 12.2l2.5 2.5 4.5-5",
  error: "M12 4 2.8 19.5h18.4ZM12 10v4.5M12 17v0",
  camera: "M4 8.5A1.5 1.5 0 0 1 5.5 7H8l1.5-2.5h5L16 7h2.5A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5ZM8.5 13a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0Z",
  undo: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
  bin: "M4.5 7h15M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5M10.5 11v5M13.5 11v5",
  search: "M4.5 10.5a6 6 0 1 1 12 0 6 6 0 0 1-12 0ZM15 15l5 5",
  tick: "M5 12.5l4.5 4.5L19 7.5",
  back: "M14.5 6l-6 6 6 6",
  next: "M9.5 6l6 6-6 6",
  down: "M6 9.5l6 6 6-6",
  box: "M4 9h16v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19ZM3 5h18v4H3ZM10 13h4",
  cash: "M3 7h18v10H3ZM9.5 12a2.5 2.5 0 1 1 5 0 2.5 2.5 0 0 1-5 0ZM6 12h.1M18 12h.1",
  clock: "M4 12a8 8 0 1 1 16 0 8 8 0 0 1-16 0ZM12 7.5V12l3 2",
  settings: "M4 7h9M17 7h3M13 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM4 17h3M11 17h9M7 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z",
  todo: "M4 6.5l1.5 1.5L8 5.5M4 12.5l1.5 1.5L8 11.5M11 7h9M11 13h9M4.5 18.5h2.5M11 18.5h9",
  shelf: "M4 4v16M20 4v16M4 10h16M4 17h16M7.5 6.5v3.5M11 5.5v4.5M14 13v4M17 12v5",
  list: "M4.5 6h.1M4.5 12h.1M4.5 18h.1M9 6h11M9 12h11M9 18h11",
  lost: "M4.5 10.5a6 6 0 1 1 12 0 6 6 0 0 1-12 0ZM15 15l5 5M9 9.5c0-2 3.2-2 3.2 0 0 1.2-1.7 1.2-1.7 2.3M10.5 13.5h.1",
  more: "M5 12h.1M12 12h.1M19 12h.1",
  home: "M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4Z",
  report: "M11.5 5H6.5A2.5 2.5 0 0 0 4 7.5v10A2.5 2.5 0 0 0 6.5 20h10a2.5 2.5 0 0 0 2.5-2.5v-5M9 15l.8-3.6L17.4 3.8l2.8 2.8-7.6 7.6Z",
  mine: "M8.5 5H6v15.5h12V5h-2.5M8.5 3.5h7V7h-7ZM9 11.5h6M9 15.5h4",
};

export type IconName = keyof typeof PATHS;

/** A line icon in the colour of its text. It only decorates: the words beside it say the same. */
export function Icon({ name, size = 24, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={`ic ${className}`.trim()} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
