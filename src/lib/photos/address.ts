export const PHOTO_WIDTHS = [240, 360, 640] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];
/** The longest side of a stored photo (process.ts). */
const FULL = 1280;

const SIZES = {
  thumb: "72px",
  card: "(min-width:1700px) 250px, (min-width:1000px) 290px, (min-width:700px) 32vw, 48vw",
  // Half of what a phone could show: the copy of 640 px, which the list has mostly loaded already, looks the same there.
  large: "(min-width:1000px) 640px, 45vw",
};

/** `srcSet` and `sizes` for a photo that this site serves itself. A signed address of the storage has one size only. */
export function photoSizes(src: string, size: keyof typeof SIZES) {
  if (!src.startsWith("/")) return undefined;
  return { srcSet: [...PHOTO_WIDTHS.map((w) => `${withWidth(src, w)} ${w}w`), `${src} ${FULL}w`].join(", "), sizes: SIZES[size] };
}

export const withWidth = (src: string, width: PhotoWidth) => `${src}${src.includes("?") ? "&" : "?"}w=${width}`;

/** The width that is asked for with ?w=, or null for the photo as it is stored. Only our own sizes are ever made. */
export function widthOf(request: Request): PhotoWidth | null {
  const asked = new URL(request.url).searchParams.get("w");
  return PHOTO_WIDTHS.find((width) => String(width) === asked) ?? null;
}

/** The storage path of a ready-made smaller copy, named from its full-size copy. */
export function sizedPhotoPath(path: string, width: PhotoWidth): string {
  return path.endsWith(".webp") ? `${path.slice(0, -5)}-${width}.webp` : `${path}-${width}`;
}

/** All ready-made smaller copy paths for a redacted photo path. */
export function allSizedPaths(path: string): string[] {
  return PHOTO_WIDTHS.map((width) => sizedPhotoPath(path, width));
}
