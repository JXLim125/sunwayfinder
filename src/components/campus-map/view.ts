import type { Floor } from "@/lib/maps";

export interface Size { w: number; h: number }
export interface Spot { x: number; y: number }
/** A spot of the plan is on the screen at spot * k + (x, y). */
export interface View { k: number; x: number; y: number }

/** Times the size at which the whole floor is seen. */
export const MAX_ZOOM = 8;

/** The whole floor, in the middle. */
export function fit(plan: Size, box: Size): View {
  const k = Math.min(box.w / plan.w, box.h / plan.h);
  return { k, x: (box.w - plan.w * k) / 2, y: (box.h - plan.h * k) / 2 };
}

/** The nearest view that shows no empty edge. A side that fits stays in the middle. */
export function bound(view: View, plan: Size, box: Size): View {
  const least = fit(plan, box).k;
  const k = Math.min(Math.max(view.k, least), least * MAX_ZOOM);
  const side = (at: number, size: number, room: number) =>
    size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, at));
  return { k, x: side(view.x, plan.w * k, box.w), y: side(view.y, plan.h * k, box.h) };
}

export const moveBy = (view: View, dx: number, dy: number, plan: Size, box: Size) =>
  bound({ k: view.k, x: view.x + dx, y: view.y + dy }, plan, box);

/** `at` is a spot of the screen. What lies under it stays there. */
export function zoomAt(view: View, times: number, at: Spot, plan: Size, box: Size): View {
  const least = fit(plan, box).k;
  const k = Math.min(Math.max(view.k * times, least), least * MAX_ZOOM);
  return bound({ k, x: at.x - ((at.x - view.x) * k) / view.k, y: at.y - ((at.y - view.y) * k) / view.k }, plan, box);
}

export const center = (spot: Spot, k: number, plan: Size, box: Size) =>
  bound({ k, x: box.w / 2 - spot.x * k, y: box.h / 2 - spot.y * k }, plan, box);

/** Where + and - zoom, on the screen: the chosen room, else the one nearest to the middle. */
export function anchor(rooms: Spot[], chosen: number, view: View, box: Size): Spot {
  const middle = { x: box.w / 2, y: box.h / 2 };
  const far = (spot: Spot) => Math.hypot(spot.x - middle.x, spot.y - middle.y);
  const seen = (rooms[chosen] ? [rooms[chosen]] : rooms)
    .map(({ x, y }) => ({ x: x * view.k + view.x, y: y * view.k + view.y }))
    .filter(({ x, y }) => x >= 0 && x <= box.w && y >= 0 && y <= box.h);
  return seen.sort((a, b) => far(a) - far(b))[0] ?? middle;
}

export interface Label { index: number; lines: string[]; x: number; y: number; turned: boolean }

export const LINE = 15;
// shortcut: means of the 13 px letters of Figtree, not measured. Measure them if the font of the site changes.
const letter = (one: string) => (/[A-Z&]/.test(one) ? 9 : /\d/.test(one) ? 7.4 : one === "-" ? 6 : 6.7);
const widthOf = (lines: string[]) => Math.max(...lines.map((line) => [...line].reduce((sum, one) => sum + letter(one), 0)));

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines.at(-1);
    if (last !== undefined && widthOf([`${last} ${word}`]) <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** The names that fit at this size, in pixels of the plan. The rest is in the list under it. */
export function labelsOf(floor: Pick<Floor, "rooms" | "w" | "h">, k: number): Label[] {
  const labels: Label[] = [];
  // The dots of the open spots stay free.
  const taken = floor.rooms.filter(({ d }) => !d).map(({ x, y }) => ({ x: x * k, y: y * k, w: 14, h: 14 }));
  const add = (index: number, lines: string[], x: number, y: number, turned = false) => {
    const [w, h] = turned ? [lines.length * LINE, widthOf(lines)] : [widthOf(lines), lines.length * LINE];
    if (taken.some((box) => Math.abs(box.x - x) < (box.w + w) / 2 && Math.abs(box.y - y) < (box.h + h) / 2)) return;
    taken.push({ x, y, w, h });
    labels.push({ index, lines, x, y, turned });
  };
  floor.rooms.forEach(({ label, x, y, w, h, d }, index) => {
    if (!d || !w || !h) return;
    for (const [across, down, turned] of [[w * k - 4, h * k - 3, false], [h * k - 4, w * k - 3, true]] as const) {
      const lines = wrap(label, across);
      if (widthOf(lines) <= across && lines.length * LINE <= down) return add(index, lines, x * k, y * k, turned);
    }
  });
  floor.rooms.forEach(({ label, x, y, d }, index) => {
    if (d) return;
    const lines = wrap(label, 110);
    const half = widthOf(lines) / 2;
    const below = 10 + (lines.length * LINE) / 2;
    const side = y * k + 2 * below > floor.h * k ? -below : below; // over its dot when there is no room under it
    add(index, lines, Math.max(half, Math.min(floor.w * k - half, x * k)), y * k + side);
  });
  return labels;
}
