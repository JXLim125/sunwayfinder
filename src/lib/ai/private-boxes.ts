import type { Box } from "@/lib/types";

export interface Point {
  x: number;
  y: number;
}

// No face and no key since version 4: the owner must recognise them.
export const THING_KINDS = ["writing", "code", "label", "card", "money", "paper", "screen"] as const;
/** One private thing with its corners in order around it, in pixels, as the model gives them. */
export interface PrivateThing {
  kind: (typeof THING_KINDS)[number];
  corners: Point[];
}

export interface FoundPrivate {
  things: PrivateThing[];
}

type Shape = Point[]; // without corners that point inwards

const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** The tightest shape without inward corners around the points. */
function hull(points: Point[]): Shape {
  const sorted = points.toSorted((a, b) => a.x - b.x || a.y - b.y);
  const side = (list: Point[]) => {
    const line: Point[] = [];
    for (const point of list) {
      while (line.length > 1 && cross(line.at(-2)!, line.at(-1)!, point) <= 0) line.pop();
      line.push(point);
    }
    return line.slice(0, -1);
  };
  return [...side(sorted), ...side(sorted.toReversed())];
}

const surface = (shape: Shape) => Math.abs(shape.reduce((sum, a, i) => sum + cross({ x: 0, y: 0 }, a, shape[(i + 1) % shape.length]), 0)) / 2;

/** The smallest rectangle around the points, turned the way they lie. */
function rectangle(points: Point[]): Shape {
  const outline = hull(points);
  return outline
    .map((a, i) => {
      const b = outline[(i + 1) % outline.length];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
      const along = outline.map(({ x, y }) => x * ux + y * uy);
      const over = outline.map(({ x, y }) => y * ux - x * uy);
      const [l, r, t, d] = [Math.min(...along), Math.max(...along), Math.min(...over), Math.max(...over)];
      return [[l, t], [r, t], [r, d], [l, d]].map(([s, o]) => ({ x: s * ux - o * uy, y: s * uy + o * ux }));
    })
    .toSorted((a, b) => surface(a) - surface(b))[0];
}

/** True when no line can be drawn between the two shapes. */
function touch(a: Shape, b: Shape): boolean {
  return [a, b].every((shape) =>
    shape.every((from, i) => {
      const to = shape[(i + 1) % shape.length];
      const places = (points: Shape) => points.map((point) => cross(from, to, point));
      const [ours, theirs] = [places(a), places(b)];
      return Math.max(...ours) >= Math.min(...theirs) && Math.max(...theirs) >= Math.min(...ours);
    })
  );
}

/** The way a shape lies, 0 to 90 degrees. */
function angleOf(shape: Shape): number {
  const [a, b] = rectangle(shape);
  return ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 360) % 90;
}

/** One shape for two that touch, or nearly: a turned rectangle where it fits, else the tightest one. Null when it would cover much more. */
function joined(a: Shape, b: Shape, gap: number): Shape | null {
  if (!touch(grown(a, gap), b)) return null;
  const tight = hull([...a, ...b]);
  // Two that lie the same way would have a step between them; two that cross or spread look better as they are.
  const turn = Math.abs(angleOf(a) - angleOf(b));
  const most = Math.min(turn, 90 - turn) < 15 ? 1.4 : 1.1;
  if (surface(grown(tight, gap / 2)) > (surface(grown(a, gap / 2)) + surface(grown(b, gap / 2))) * most) return null;
  const straight = rectangle(tight);
  const largest = surface(a) > surface(b) ? a : b;
  if (surface(tight) <= surface(largest) * 1.02) return largest;
  return surface(straight) <= surface(tight) * 1.2 ? straight : tight;
}

function joinAll(shapes: Shape[], gap: number): Shape[] {
  for (const [i, a] of shapes.entries()) {
    for (const [j, b] of shapes.entries()) {
      const one = j > i ? joined(a, b, gap) : null;
      if (one) return joinAll([...shapes.filter((shape) => shape !== a && shape !== b), one], gap);
    }
  }
  return shapes;
}

/** Moves every side outwards by the same distance. */
function grown(shape: Shape, by: number): Shape {
  if (shape.length < 3) return hull(shape.flatMap(({ x, y }) => [[-by, -by], [by, -by], [by, by], [-by, by]].map(([dx, dy]) => ({ x: x + dx, y: y + dy }))));
  // hull() goes round in one direction, so the outside is always on the same side.
  const outline = hull(shape);
  const normals = outline.map((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.y - a.y) / length, y: (a.x - b.x) / length };
  });
  return outline.map(({ x, y }, i) => {
    const [a, b] = [normals.at(i - 1)!, normals[i]];
    const far = by / Math.max(0.4, 1 + a.x * b.x + a.y * b.y); // a very sharp corner would go too far
    return { x: x + (a.x + b.x) * far, y: y + (a.y + b.y) * far };
  });
}

/**
 * The shapes to paint black, as fractions of the photo: one for each private thing, turned the way it lies. Things that
 * lie over each other become one. `applyBoxes` adds a small round edge outside each. `wide` is for the second try.
 */
export function boxesToPaint({ things }: FoundPrivate, width: number, height: number, wide = false): Box[] {
  const longSide = Math.max(width, height);
  const photo = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];

  // Corners in a wrong order, or fewer than four, still give the place.
  const outline = (corners: Point[]): Shape => {
    const tight = hull(corners);
    return tight.length === 4 ? tight : tight.length > 2 ? rectangle(tight) : grown(corners, longSide * 0.01);
  };
  // Letters and cards reach a little over the lines that the model draws around them. The frame of a screen has to stay.
  const covers = things
    .filter(({ corners }) => corners.length > 0)
    .map(({ kind, corners }) => (kind === "screen" ? outline(corners) : grown(outline(corners), longSide * 0.008)));
  const shapes = joinAll((wide ? covers.map((shape) => grown(shape, longSide * 0.02)) : covers).filter((shape) => touch(shape, photo)), longSide * 0.015);

  const part = (value: number) => Math.round(value * 10_000) / 10_000;
  const share = (value: number) => part(Math.min(1, Math.max(0, value)));
  return shapes.map((shape) => {
    const [xs, ys] = [shape.map(({ x }) => x / width), shape.map(({ y }) => y / height)];
    const [x, y] = [share(Math.min(...xs)), share(Math.min(...ys))];
    return {
      x,
      y,
      width: part(share(Math.max(...xs)) - x),
      height: part(share(Math.max(...ys)) - y),
      points: shape.map((point) => [part(point.x / width), part(point.y / height)]),
    };
  });
}
