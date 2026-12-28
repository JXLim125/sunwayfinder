import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { boxesToPaint, THING_KINDS, type Point, type PrivateThing } from "@/lib/ai/private-boxes";
import { applyBoxes, blurPhoto, cleanPhoto, MAX_PHOTO_BYTES, PhotoError } from "@/lib/photos/process";
import type { Box } from "@/lib/types";

// All pictures are made here.
const plain = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#ffffff" } });
const white = (width = 400, height = 300) => plain(width, height).png().toBuffer();

/** A pattern of black and white lines, as fine as small writing. */
function striped(width = 400, height = 300) {
  const pixels = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) pixels.fill(Math.floor((i % width) / 4) % 2 ? 255 : 0, i * 3, i * 3 + 3);
  return sharp(pixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

async function greyAt(photo: Buffer) {
  const { data, info } = await sharp(photo).greyscale().raw().toBuffer({ resolveWithObject: true });
  return (x: number, y: number) => data[(Math.round(y) * info.width + Math.round(x)) * info.channels];
}

const rectangle = (left: number, top: number, right: number, bottom: number): Point[] => [
  { x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom },
];

/** Every pixel inside the area, edges included, is black. */
async function assertBlack(boxes: Box[], [left, top, right, bottom]: number[]) {
  const at = await greyAt(await applyBoxes(await white(), boxes));
  for (let y = top; y <= bottom; y += 2) {
    for (let x = left; x <= right; x += 2) assert.ok(at(x, y) < 20, `not black at ${x}, ${y}`);
  }
  assert.ok(at(5, 290) > 235, "far from the box the photo stays");
}

const paint = (kind: PrivateThing["kind"], corners: Point[], wide = false) => boxesToPaint({ things: [{ kind, corners }] }, 400, 300, wide);

// Written out here: a loop over THING_KINDS would not notice a kind that was taken out of it.
const COVERED = ["writing", "code", "label", "card", "money", "paper", "screen"] as const;

test("every kind of private thing gets a black shape that covers it", async () => {
  for (const kind of COVERED) {
    assert.ok(THING_KINDS.includes(kind), `${kind} is not in THING_KINDS`);
    const boxes = paint(kind, rectangle(100, 80, 220, 160));
    assert.equal(boxes.length, 1, kind);
    await assertBlack(boxes, [100, 80, 220, 160]);
  }
});

test("corners in a wrong order, or only two of them, still give the place", async () => {
  const [a, b, c, d] = rectangle(100, 80, 220, 160);
  await assertBlack(paint("card", [a, c, b, d]), [100, 80, 220, 160]);
  const at = await greyAt(await applyBoxes(await white(), paint("card", [a, c])));
  for (const { x, y } of [a, { x: 160, y: 120 }, c]) assert.ok(at(x, y) < 20, `${x}, ${y}`);
});

test("a turned card is covered up to its corners", async () => {
  const boxes = paint("card", [{ x: 200, y: 60 }, { x: 300, y: 160 }, { x: 200, y: 260 }, { x: 100, y: 160 }]);
  const at = await greyAt(await applyBoxes(await white(), boxes));
  for (const [x, y] of [[200, 61], [299, 160], [200, 259], [101, 160], [200, 160], [250, 110]]) assert.ok(at(x, y) < 20, `${x}, ${y}`);
  assert.ok(at(110, 70) > 235, "the empty corner beside a turned card stays");
});

test("two things that lie over each other become one shape that covers both", async () => {
  const boxes = boxesToPaint({ things: [{ kind: "writing", corners: rectangle(100, 80, 200, 120) }, { kind: "code", corners: rectangle(150, 80, 260, 120) }] }, 400, 300);
  assert.equal(boxes.length, 1);
  await assertBlack(boxes, [100, 80, 260, 120]);
});

test("the second try paints wider", () => {
  const [normal] = paint("writing", rectangle(100, 80, 220, 160));
  const [wide] = paint("writing", rectangle(100, 80, 220, 160), true);
  assert.ok(wide.x < normal.x && wide.y < normal.y && wide.width > normal.width && wide.height > normal.height);
});

test("a thing over the edge is cut to the photo, and one far outside is left out", () => {
  const [box] = paint("paper", rectangle(-50, -50, 100, 100));
  assert.ok(box.x === 0 && box.y === 0 && box.x + box.width <= 1 && box.y + box.height <= 1);
  assert.deepEqual(paint("paper", rectangle(900, 900, 950, 950)), []);
  assert.deepEqual(paint("paper", []), []);
});

test("a box without corners is painted black, also when it reaches over the edge", async () => {
  await assertBlack([{ x: 0.25, y: 0.25, width: 0.25, height: 0.25 }], [100, 75, 199, 149]);
  await assertBlack([{ x: 0.5, y: -1, width: 9, height: 1.5 }], [200, 0, 399, 149]);
});

test("a blurred photo keeps its size and nothing fine can be read on it", async () => {
  const blurred = await blurPhoto(await striped());
  const meta = await sharp(blurred).metadata();
  assert.deepEqual([meta.width, meta.height], [400, 300]);
  const [channel] = (await sharp(blurred).greyscale().stats()).channels;
  assert.ok(channel.max - channel.min < 40, `lines still seen: ${channel.min} to ${channel.max}`);
});

test("large writing cannot be read on a blurred photo either", async () => {
  // Black and white blocks of 8 pixels on a photo of 1280: as tall as a printed name in a close photo.
  const blocks = await sharp(await striped(160, 120)).resize(1280, 960, { kernel: "nearest" }).png().toBuffer();
  const [channel] = (await sharp(await blurPhoto(blocks)).greyscale().stats()).channels;
  assert.ok(channel.stdev < 8, `deviation ${channel.stdev}`);
});

test("GPS and other hidden data are removed", async () => {
  const taken = await plain(60, 40)
    .withExif({ IFD0: { Copyright: "Alex" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "3/1 4/1 0/1" } })
    .jpeg()
    .toBuffer();
  assert.ok((await sharp(taken).metadata()).exif, "the test photo has no hidden data");
  const clean = await cleanPhoto(taken);
  const meta = await sharp(clean).metadata();
  assert.deepEqual([meta.format, meta.exif, meta.xmp, meta.iptc], ["webp", undefined, undefined, undefined]);
  assert.ok(!clean.includes("Alex"));
});

test("a photo from a phone held upright is turned, and a large one is made smaller", async () => {
  const meta = await sharp(await cleanPhoto(await plain(2000, 1000).withMetadata({ orientation: 6 }).jpeg().toBuffer())).metadata();
  assert.deepEqual([meta.width, meta.height, meta.orientation], [640, 1280, undefined]);
});

const refuses = (buffer: Buffer, code: PhotoError["code"]) =>
  assert.rejects(cleanPhoto(buffer), (error) => error instanceof PhotoError && error.code === code);

test("a file that is no JPEG, PNG or WebP is refused", async () => {
  await refuses(Buffer.alloc(0), "not_an_image");
  await refuses(Buffer.from("just some text, not a photo"), "not_an_image");
  await refuses(await plain(20, 20).gif().toBuffer(), "not_an_image");
  await refuses(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'), "not_an_image");
  await refuses(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from("broken photo data")]), "not_an_image");
});

test("a file over 4 MB is refused", async () => {
  await refuses(Buffer.concat([await white(), Buffer.alloc(MAX_PHOTO_BYTES)]), "too_large");
});

test("a photo with too many pixels is refused", async () => {
  await refuses(await white(8000, 5001), "too_many_pixels");
});
