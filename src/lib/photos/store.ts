import "server-only";
import { randomUUID } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import { allSizedPaths } from "./address";

// These functions do not check roles; every caller must check permissions first.

export const PHOTO_BUCKETS = [
  "originals",
  "redacted",
  "claims",
  "lost",
] as const;

export type PhotoBucket = (typeof PHOTO_BUCKETS)[number];

export const SIGNED_URL_TTL_SECONDS = 300;
/** An original shows what is private, and its address needs no login. It is opened by a press, so it loads at once. */
const ORIGINAL_TTL_SECONDS = 60;

const SAFE_PATH_RE = /^[A-Za-z0-9_-][A-Za-z0-9_/.-]{0,199}$/;

export interface StorageBucketApi {
  upload(
    path: string,
    fileBody: Buffer,
    fileOptions?: { contentType?: string; upsert?: boolean }
  ): Promise<{ data: { path: string } | null; error: { message: string } | null }>;
  download(
    path: string,
    options?: object,
    parameters?: { signal?: AbortSignal }
  ): Promise<{ data: Blob | null; error: { message: string } | null }>;
  createSignedUrl(
    path: string,
    expiresIn: number
  ): Promise<{
    data: { signedUrl: string } | null;
    error: { message: string } | null;
  }>;
}

export interface DeletingClient {
  storage: {
    from(bucket: string): {
      remove(
        paths: string[]
      ): Promise<{ data: unknown; error: { message: string } | null }>;
    };
  };
}

export interface StorageClient {
  storage: {
    from(bucket: string): StorageBucketApi;
  };
}

export function isSafePath(path: string): boolean {
  return SAFE_PATH_RE.test(path) && !path.includes("..");
}

function assertSafePath(path: string): void {
  if (!isSafePath(path)) {
    throw new Error("Invalid storage path");
  }
}

export async function savePhotoAt(
  bucket: PhotoBucket,
  path: string,
  buffer: Buffer,
  client: StorageClient = adminClient(),
  options: { upsert?: boolean } = {}
): Promise<string> {
  assertSafePath(path);
  const { error } = await client.storage.from(bucket).upload(path, buffer, {
    contentType: "image/webp",
    upsert: options.upsert ?? false,
  });
  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }
  return path;
}

export async function savePhoto(
  bucket: PhotoBucket,
  buffer: Buffer,
  client: StorageClient = adminClient()
): Promise<string> {
  return savePhotoAt(bucket, `${randomUUID()}.webp`, buffer, client);
}

export async function readPhoto(
  bucket: PhotoBucket,
  path: string,
  client: StorageClient = adminClient(),
  signal?: AbortSignal
): Promise<Buffer> {
  assertSafePath(path);
  const { data, error } = await client.storage.from(bucket).download(path, {}, { signal });
  if (error || !data) {
    throw new Error(
      `Storage download failed: ${error?.message ?? "empty response"}`
    );
  }
  return Buffer.from(await data.arrayBuffer());
}

/** Erases the photos for good, including any ready-made smaller copies of a redacted photo. A photo that is already gone is no error. */
export async function deletePhotos(
  bucket: PhotoBucket,
  paths: readonly string[],
  client: DeletingClient = adminClient()
): Promise<void> {
  paths.forEach(assertSafePath);
  if (paths.length === 0) return;
  const targets =
    bucket === "redacted"
      ? [...new Set(paths.flatMap((path) => [path, ...allSizedPaths(path)]))]
      : [...paths];
  const { error } = await client.storage.from(bucket).remove(targets);
  if (error) {
    throw new Error(`Storage delete failed: ${error.message}`);
  }
}

export async function signedUrl(
  bucket: PhotoBucket,
  path: string,
  client: StorageClient = adminClient()
): Promise<string> {
  assertSafePath(path);
  const { data, error } = await client.storage
    .from(bucket)
    .createSignedUrl(path, bucket === "originals" ? ORIGINAL_TTL_SECONDS : SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) {
    throw new Error(
      `Storage signedUrl failed: ${error?.message ?? "empty response"}`
    );
  }
  return data.signedUrl;
}
