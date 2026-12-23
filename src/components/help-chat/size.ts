// The size of the open chat on a laptop or tablet. On a phone it is a sheet and has none.
export interface Size {
  width: number;
  height: number;
}

export const SIZE_MIN: Size = { width: 300, height: 360 };
const WIDEST = 640;
const EDGE = 16; // free on each side, as in help-chat.css
const STEP = 20;

/** Between the smallest size and the window. */
export function fitSize({ width, height }: Size, room: Size): Size {
  const fit = (value: number, least: number, most: number) => Math.round(Math.max(least, Math.min(value, most)));
  return {
    width: fit(width, SIZE_MIN.width, Math.min(WIDEST, room.width - 2 * EDGE)),
    height: fit(height, SIZE_MIN.height, room.height - 2 * EDGE),
  };
}

/** The handle is at the top left, so left and up make the chat larger. */
export function stepSize({ width, height }: Size, key: string): Size | null {
  const change: Record<string, [number, number]> = {
    ArrowLeft: [STEP, 0],
    ArrowRight: [-STEP, 0],
    ArrowUp: [0, STEP],
    ArrowDown: [0, -STEP],
  };
  const by = change[key];
  return by ? { width: width + by[0], height: height + by[1] } : null;
}

/** What sessionStorage gave back, or null. */
export function readSize(text: string | null): Size | null {
  try {
    const size: unknown = JSON.parse(text ?? "");
    if (typeof size !== "object" || size === null) return null;
    const { width, height } = size as Record<string, unknown>;
    return Number.isFinite(width) && Number.isFinite(height) ? { width: width as number, height: height as number } : null;
  } catch {
    return null;
  }
}
