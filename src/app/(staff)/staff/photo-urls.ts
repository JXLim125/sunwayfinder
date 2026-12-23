import "server-only";
import { sizedPhotoPath, type PhotoWidth } from "@/lib/photos/address";
import { SIGNED_URL_TTL_SECONDS, type PhotoBucket } from "@/lib/photos/store";
import { adminClient } from "@/lib/supabase/admin";
import { photoStateOf } from "./items/[id]/item-rules";

/** Ready-made size signed for staff lists (cards and thumbs); the item page's large view signs the full copy directly. */
export const STAFF_LIST_WIDTH: PhotoWidth = 360;

interface PhotoRow {
  id: string;
  status: string;
  photo_status: string;
  redacted_path: string | null;
}

interface SigningClient {
  storage: {
    from(bucket: string): {
      createSignedUrls(
        paths: string[],
        expiresIn: number
      ): PromiseLike<{ data: { path: string | null; signedUrl: string | null }[] | null; error: { message: string } | null }>;
    };
  };
}

/**
 * An address for a few minutes for each path, all in one request. When `width` is set (for redacted copies), signs the
 * ready-made smaller copy and falls back to the full copy only for older photos that do not have one yet.
 * Check the role before you call this.
 */
export async function signedUrls(
  bucket: PhotoBucket,
  paths: string[],
  client: () => SigningClient = adminClient,
  width?: PhotoWidth
): Promise<Map<string | null, string>> {
  const urls = new Map<string | null, string>();
  const unique = [...new Set(paths)];
  if (unique.length === 0) return urls;
  const storage = client().storage.from(bucket);
  if (!width) {
    const { data, error } = await storage.createSignedUrls(unique, SIGNED_URL_TTL_SECONDS);
    // A list without photos still works, so this is no reason for the error page.
    if (error) console.error("Could not get the photos of a list", error.message);
    for (const { path, signedUrl } of data ?? []) if (signedUrl) urls.set(path, signedUrl);
    return urls;
  }

  const sizedToOriginal = new Map(unique.map((path) => [sizedPhotoPath(path, width), path]));
  const { data, error } = await storage.createSignedUrls([...sizedToOriginal.keys()], SIGNED_URL_TTL_SECONDS);
  if (error) {
    console.error("Could not get the photos of a list", error.message);
    return urls;
  }
  for (const { path, signedUrl } of data ?? []) {
    const original = path ? sizedToOriginal.get(path) : undefined;
    if (original && signedUrl) urls.set(original, signedUrl);
  }

  const missing = unique.filter((path) => !urls.has(path));
  if (missing.length > 0) {
    const fallback = await storage.createSignedUrls(missing, SIGNED_URL_TTL_SECONDS);
    if (fallback.error) console.error("Could not get the photos of a list", fallback.error.message);
    for (const { path, signedUrl } of fallback.data ?? []) if (signedUrl) urls.set(path, signedUrl);
  }
  return urls;
}

/**
 * Adds `photo`, the address of the covered copy: only for a photo that everybody may see. Never the original. The photo
 * of a stored item is public, so it comes small and from the public address; `v` changes with every new copy.
 * Non-stored items sign the ready-made small copy (`STAFF_LIST_WIDTH`), falling back to full size for older photos.
 * Check the role before you call this.
 */
export async function withPhotos<T extends PhotoRow>(
  items: T[],
  client?: () => SigningClient
): Promise<(T & { photo: string | null })[]> {
  const shown = items.filter((item) => photoStateOf(item) === "photo");
  const urls = await signedUrls(
    "redacted",
    shown.filter((item) => item.status !== "stored").map((item) => item.redacted_path!),
    client,
    STAFF_LIST_WIDTH
  );
  const addressOf = (item: T) =>
    item.status === "stored" ? `/api/photo/${item.id}?v=${encodeURIComponent(item.redacted_path!)}` : (urls.get(item.redacted_path) ?? null);
  return items.map((item) => ({ ...item, photo: shown.includes(item) ? addressOf(item) : null }));
}
