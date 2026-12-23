import "server-only";
import sharp, { type Metadata } from "sharp";
import type { Box } from "@/lib/types";

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 40_000_000;
export const MAX_DIMENSION = 1280;
export const TARGET_BYTES = 200 * 1024;
export const RESIZE_WEBP_QUALITY = 74;

const WEBP_QUALITY_STEPS = [80, 68, 56, 44, 32] as const;

export type PhotoErrorCode = "not_an_image" | "too_large" | "too_many_pixels";

export class PhotoError extends Error {
  readonly code: PhotoErrorCode;

  constructor(code: PhotoErrorCode, message?: string) {
    super(message ?? code);
    this.name = "PhotoError";
    this.code = code;
  }
}

type AllowedFormat = "jpeg" | "png" | "webp";

function detectFormatByMagic(buffer: Buffer): AllowedFormat | null {
  if (buffer.byteLength < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "webp";
  }

  return null;
}

function isPixelLimitError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return /pixel limit/i.test(err.message);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export async function cleanPhoto(buffer: Buffer): Promise<Buffer> {
  if (buffer.byteLength === 0) {
    throw new PhotoError("not_an_image");
  }
  if (buffer.byteLength > MAX_PHOTO_BYTES) {
    throw new PhotoError("too_large");
  }

  const magicFormat = detectFormatByMagic(buffer);
  if (!magicFormat) {
    throw new PhotoError("not_an_image");
  }

  let meta: Metadata;
  try {
    meta = await sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      pages: 1,
    }).metadata();
  } catch (err) {
    if (isPixelLimitError(err)) {
      throw new PhotoError("too_many_pixels");
    }
    throw new PhotoError("not_an_image");
  }

  if (
    meta.format !== magicFormat ||
    !meta.width ||
    !meta.height ||
    meta.width <= 0 ||
    meta.height <= 0
  ) {
    throw new PhotoError("not_an_image");
  }

  const frameHeight = meta.pageHeight ?? meta.height;
  if (meta.width * frameHeight > MAX_INPUT_PIXELS) {
    throw new PhotoError("too_many_pixels");
  }

  try {
    const pipeline = sharp(buffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      pages: 1,
    })
      .rotate()
      .resize({
        width: MAX_DIMENSION,
        height: MAX_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      });

    let result: Buffer | null = null;
    for (const quality of WEBP_QUALITY_STEPS) {
      result = await pipeline.clone().webp({ quality }).toBuffer();
      if (result.byteLength <= TARGET_BYTES) {
        return result;
      }
    }
    return result!;
  } catch (err) {
    if (isPixelLimitError(err)) {
      throw new PhotoError("too_many_pixels");
    }
    throw new PhotoError("not_an_image");
  }
}

const open = (buffer: Buffer) => sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS, pages: 1 });

/** Resizes a photo to at most `width` pixels wide in WebP (same quality as on-the-fly serving), without enlarging smaller photos. */
export async function resizeToWidth(photo: Buffer, width: number): Promise<Buffer> {
  return open(photo).resize({ width, withoutEnlargement: true }).webp({ quality: RESIZE_WEBP_QUALITY }).toBuffer();
}

async function sizeOf(buffer: Buffer): Promise<{ width: number; height: number }> {
  let meta: Metadata;
  try {
    meta = await open(buffer).metadata();
  } catch (err) {
    if (isPixelLimitError(err)) {
      throw new PhotoError("too_many_pixels");
    }
    throw new PhotoError("not_an_image");
  }

  const width = meta.width;
  const height = meta.pageHeight ?? meta.height;
  if (!width || !height || width <= 0 || height <= 0) {
    throw new PhotoError("not_an_image");
  }
  return { width, height };
}

/**
 * Paints the boxes black. A box with `points` gets a small round edge outside them, so that it looks neat and still
 * covers all of its place. A box without them is painted as it is.
 */
export async function applyBoxes(
  buffer: Buffer,
  boxes: readonly Box[]
): Promise<Buffer> {
  const { width, height } = await sizeOf(buffer);
  const edge = Math.max(width, height) * 0.016;

  const shapes: string[] = [];
  for (const box of boxes) {
    if (
      !Number.isFinite(box.x) ||
      !Number.isFinite(box.y) ||
      !Number.isFinite(box.width) ||
      !Number.isFinite(box.height) ||
      box.width <= 0 ||
      box.height <= 0
    ) {
      continue;
    }

    const x1 = clamp(box.x, 0, 1);
    const y1 = clamp(box.y, 0, 1);
    const x2 = clamp(box.x + box.width, 0, 1);
    const y2 = clamp(box.y + box.height, 0, 1);
    if (x2 <= x1 || y2 <= y1) continue;

    const { points } = box;
    if (Array.isArray(points) && points.length > 2 && points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))) {
      shapes.push(`<polygon points="${points.map(([x, y]) => `${x * width},${y * height}`).join(" ")}" fill="#000000" stroke="#000000" stroke-width="${edge}" stroke-linejoin="round"/>`);
      continue;
    }

    const left = Math.floor(x1 * width);
    const top = Math.floor(y1 * height);
    const right = Math.ceil(x2 * width);
    const bottom = Math.ceil(y2 * height);

    if (right > left && bottom > top) {
      shapes.push(
        `<rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" fill="#000000" fill-opacity="1"/>`
      );
    }
  }

  let pipeline = open(buffer);

  if (shapes.length > 0) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${shapes.join("")}</svg>`;
    pipeline = pipeline.composite([{ input: Buffer.from(svg), top: 0, left: 0 }]);
  }

  return pipeline
    .flatten({ background: "#000000" })
    .webp({ quality: 80 })
    .toBuffer();
}

const BLUR_CELLS = 20;

/**
 * The photo so blurred that nothing on it can be read: at most 20 cells along its long side, and those are smoothed too.
 * Only these few cells reach the copy, so no tool can bring the details back.
 */
export async function blurPhoto(buffer: Buffer): Promise<Buffer> {
  const { width, height } = await sizeOf(buffer);
  // Two steps: one pipeline would put the blur before the sizes.
  const cells = await open(buffer)
    .flatten({ background: "#ffffff" })
    .resize({ width: BLUR_CELLS, height: BLUR_CELLS, fit: "inside", fastShrinkOnLoad: false })
    .blur(1.2)
    .png()
    .toBuffer();
  return sharp(cells).resize({ width, height, fit: "fill", kernel: "cubic" }).webp({ quality: 80 }).toBuffer();
}

const STEP = 24; // a line of writing fills one square of this size
const SEEN = 14; // a step between two pixels that an eye can see after somebody makes the photo brighter
const WRITING = 0.06; // the part of a square that such steps fill when there is writing in it

/** Says of a place in this photo that nothing can be read there, because it is dark or plain all over: a screen that is off. */
export async function blankFinder(photo: Buffer): Promise<(corners: { x: number; y: number }[]) => boolean> {
  const { data, info } = await open(photo).greyscale().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  const at = (x: number, y: number) => data[(y * width + x) * channels];

  return (corners) => {
    if (corners.length < 3) return false;
    const middle = { x: corners.reduce((sum, { x }) => sum + x, 0) / corners.length, y: corners.reduce((sum, { y }) => sum + y, 0) / corners.length };
    // Without the frame of the screen, which is an edge of its own.
    const shape = corners.map(({ x, y }) => ({ x: x + (middle.x - x) * 0.1, y: y + (middle.y - y) * 0.1 }));
    const isInside = (x: number, y: number) =>
      shape.reduce((inside, a, i) => {
        const b = shape[(i + 1) % shape.length];
        return a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x ? !inside : inside;
      }, false);

    const squares = new Map<string, { all: number; steps: number }>();
    const range = (values: number[], end: number) => [Math.max(0, Math.floor(Math.min(...values))), Math.min(end - 2, Math.ceil(Math.max(...values)))];
    const [left, right] = range(shape.map(({ x }) => x), width);
    const [top, bottom] = range(shape.map(({ y }) => y), height);
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        if (!isInside(x, y)) continue;
        const key = `${Math.floor(x / STEP)} ${Math.floor(y / STEP)}`;
        const square = squares.get(key) ?? { all: 0, steps: 0 };
        square.all++;
        if (Math.max(Math.abs(at(x, y) - at(x + 1, y)), Math.abs(at(x, y) - at(x, y + 1))) > SEEN) square.steps++;
        squares.set(key, square);
      }
    }
    const full = [...squares.values()].filter(({ all }) => all > (STEP * STEP) / 4);
    return full.length > 0 && full.every(({ all, steps }) => steps / all < WRITING);
  };
}
