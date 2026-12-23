import "server-only";
import { createHash } from "node:crypto";
import { adminClient } from "@/lib/supabase/admin";
import { patientFetch } from "@/lib/supabase/patient-fetch";
import { sizedPhotoPath, widthOf, type PhotoWidth } from "./address";
import { isSafePath, readPhoto, type StorageClient } from "./store";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PhotoRouteClient extends StorageClient {
  from(table: string): {
    select(columns: string): {
      in(
        column: string,
        values: readonly string[]
      ): PromiseLike<{
        data: unknown;
        error: { message: string } | null;
      }>;
    };
  };
}

interface PublicPhotoRow {
  id: string;
  status?: unknown;
  deleted_at?: unknown;
  photo_status?: unknown;
  redacted_path?: unknown;
}

function notFoundResponse(): Response {
  return new Response(null, {
    status: 404,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

// Only the browser may keep it: 60 seconds without a question, then shown at once while checked behind it for up to an
// hour (stale-while-revalidate; must-revalidate cannot stay with it). "private" keeps it out of every shared cache (the
// CDN of Vercel too), so a new visitor never sees a hidden, deleted or replaced photo, and someone who saw it before sees
// a deleted photo at most one last time while the background check gets 404 no-store.
const KEEP = "private, max-age=60, stale-while-revalidate=3600";

/** How long a `sized: false` hint is remembered before re-probing (so a running server picks up backfilled copies). */
const UNSIZED_TTL_MS = 60_000;

/**
 * What this program remembers of an item: the last approved storage path, whether that path has ready-made smaller copies,
 * and the small copies that it sent already. So the storage download can overlap with the database check, or is not
 * needed at all. It never says whether a photo may be sent: every request asks the database for that, a copy is sent only
 * when the row names exactly this path, and a refusal forgets all of it.
 */
interface PathHint {
  path: string;
  /** Unknown until a sized request has looked. `false` expires after UNSIZED_TTL_MS so backfilled copies are picked up. */
  sized?: boolean;
  sizedAt?: number;
  /** The ready-made copies of `path`, as they are stored. A path never gets another picture (store.ts, savePhoto). */
  copies?: Map<PhotoWidth, Buffer>;
}

const MAX_HINTS = 500;
/** All kept copies together. A ready-made copy has 2 to 40 KB; a larger one than MAX_COPY_BYTES is not kept. */
const MAX_KEPT_BYTES = 8 * 1024 * 1024;
const MAX_COPY_BYTES = 64 * 1024;
const clientPathHints = new WeakMap<PhotoRouteClient, Map<string, PathHint>>();
/** One for the whole program: the hints and the shared questions below belong to a client. */
let ownClient: PhotoRouteClient | undefined;

function hintsFor(client: PhotoRouteClient): Map<string, PathHint> {
  let hints = clientPathHints.get(client);
  if (!hints) {
    hints = new Map();
    clientPathHints.set(client, hints);
  }
  return hints;
}

function rememberHint(hints: Map<string, PathHint>, itemId: string, hint: PathHint): void {
  const before = hints.get(itemId);
  if (before?.path === hint.path) hint.copies = before.copies;
  if (before) hints.delete(itemId);
  else if (hints.size >= MAX_HINTS) {
    const oldest = hints.keys().next().value;
    if (oldest !== undefined) hints.delete(oldest);
  }
  hints.set(itemId, hint);
}

/** Above MAX_KEPT_BYTES the photos that nobody asked for the longest time lose their copies. */
function keepCopy(hints: Map<string, PathHint>, itemId: string, width: PhotoWidth, photo: Buffer): void {
  const hint = hints.get(itemId);
  if (!hint || photo.byteLength > MAX_COPY_BYTES) return;
  (hint.copies ??= new Map()).set(width, photo);
  let total = 0;
  for (const each of [...hints.values()].reverse()) {
    for (const copy of each.copies?.values() ?? []) total += copy.byteLength;
    if (total > MAX_KEPT_BYTES) each.copies = undefined;
  }
}

/** So long a question to the database waits for the other photos of the same page. */
const GATHER_MS = 5;
/** The ids stand in the address of the question, so it must stay short. */
const MAX_TOGETHER = 50;

interface RowQuestion {
  ids: Set<string>;
  rows: Promise<Map<string, PublicPhotoRow>>;
}

/** The question of each client that still waits for more photos. */
const openQuestions = new WeakMap<PhotoRouteClient, RowQuestion>();

/** The rows as they are now. A question that fails gives none, so all of its photos are refused. */
async function readRows(ids: string[], client: PhotoRouteClient): Promise<Map<string, PublicPhotoRow>> {
  try {
    const { data, error } = await client
      .from("items")
      .select("id, status, photo_status, redacted_path, deleted_at")
      .in("id", ids);
    return new Map(error || !Array.isArray(data) ? [] : (data as PublicPhotoRow[]).map((row) => [row.id, row]));
  } catch {
    return new Map();
  }
}

async function askTogether(ids: Set<string>, client: PhotoRouteClient): Promise<Map<string, PublicPhotoRow>> {
  await new Promise((resolve) => setTimeout(resolve, GATHER_MS));
  if (openQuestions.get(client)?.ids === ids) openQuestions.delete(client); // from here on nobody joins
  return readRows([...ids], client);
}

/**
 * The row of an item as it is now, or null, also when the question failed. Photos that are asked for within GATHER_MS
 * share one question: the 11 photos of Home sent 11, which needed up to 11 new connections and which the database answered
 * one after the other. A question is sent only after all of its requests came in, and nobody joins one that was sent, so
 * no request ever gets an answer that is older than the request itself. Nothing of the answer is kept.
 * `alone` is for a photo that must be downloaded after the answer: its question opens the connection that its download
 * then uses, and sharing made the first photos of a new program about 45 ms slower.
 */
async function readRow(itemId: string, client: PhotoRouteClient, alone: boolean): Promise<PublicPhotoRow | null> {
  const id = itemId.toLowerCase(); // as the database writes it
  if (alone) return (await readRows([id], client)).get(id) ?? null;
  let question = openQuestions.get(client);
  if (!question || question.ids.size >= MAX_TOGETHER) {
    const ids = new Set<string>();
    question = { ids, rows: askTogether(ids, client) };
    openQuestions.set(client, question);
  }
  question.ids.add(id);
  return (await question.rows).get(id) ?? null;
}

function etagOf(redactedPath: string, width: PhotoWidth | null): string {
  return `"${createHash("sha256").update(`${redactedPath} ${width}`).digest("base64url").slice(0, 22)}"`;
}

/** Reads the pixel width from a WebP header without decoding the image, or null if not WebP. */
function webpWidth(buf: Buffer): number | null {
  if (buf.byteLength < 30 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    return null;
  }
  const chunk = buf.toString("ascii", 12, 16);
  if (chunk === "VP8 " && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
    return buf.readUInt16LE(26) & 0x3fff;
  }
  if (chunk === "VP8L" && buf[20] === 0x2f) {
    return (buf[21] | ((buf[22] & 0x3f) << 8)) + 1;
  }
  if (chunk === "VP8X") {
    return (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1;
  }
  return null;
}

async function tryReadPhoto(path: string, client: StorageClient, signal?: AbortSignal): Promise<Buffer | null> {
  try {
    return await readPhoto("redacted", path, client, signal);
  } catch {
    return null;
  }
}

interface Fetched {
  photo: Buffer;
  /** True when it is the ready-made copy of the asked width, false when it is the full-size covered copy. */
  ready: boolean;
}

/**
 * Starts the download of a covered photo in the asked width. When it is not known whether the path has ready-made copies,
 * the ready-made and the full copy are asked for together, so a photo without copies costs no extra round; the full
 * download is cancelled once the ready-made copy is there. `cancel` drops whatever is still running.
 */
function startFetch(path: string, width: PhotoWidth | null, sized: boolean | undefined, client: StorageClient) {
  const stop = new AbortController();
  const full = () => tryReadPhoto(path, client, stop.signal);
  const result = (async (): Promise<Fetched | null> => {
    if (width === null || sized === false) {
      const photo = await full();
      return photo && { photo, ready: false };
    }
    const readyPromise = tryReadPhoto(sizedPhotoPath(path, width), client, stop.signal);
    const fullEarly = sized === undefined ? full() : null;
    const ready = await readyPromise;
    if (ready) {
      stop.abort();
      return { photo: ready, ready: true };
    }
    // A known-sized path missing this one width is not expected; it still works, with a second round.
    const photo = await (fullEarly ?? full());
    return photo && { photo, ready: false };
  })();
  return { result, cancel: () => stop.abort() };
}

/** The photo as it is stored, or a smaller copy. */
export async function inWidth(photo: Buffer, width: number | null): Promise<Buffer> {
  if (width === null) return photo;
  // Only now, because it loads the image library, which a new server does not need for a ready-made copy.
  const { resizeToWidth } = await import("./process");
  return resizeToWidth(photo, width);
}

async function finalizeFetched(fetched: Fetched, width: PhotoWidth | null): Promise<Buffer> {
  if (width !== null && !fetched.ready) {
    // Old photo without a ready-made smaller copy: resize the full-size covered copy.
    return inWidth(fetched.photo, width);
  }
  if (width !== null) {
    const actualWidth = webpWidth(fetched.photo);
    if (actualWidth !== null && actualWidth > width) return inWidth(fetched.photo, width);
  }
  return fetched.photo;
}

/**
 * Reads a covered photo from the `redacted` bucket at the asked width: tries the ready-made smaller copy first and falls
 * back to resizing the full copy when none exists. Caller must check permissions first.
 */
export async function readSizedRedactedPhoto(
  path: string,
  width: PhotoWidth | null,
  client: StorageClient = adminClient()
): Promise<Buffer | null> {
  const fetched = await startFetch(path, width, undefined, client).result;
  return fetched ? finalizeFetched(fetched, width) : null;
}

export async function getPublicPhotoResponse(
  itemId: string,
  client?: PhotoRouteClient,
  request?: Request
): Promise<Response> {
  if (!UUID_RE.test(itemId)) {
    return notFoundResponse();
  }

  const resolvedClient = client ?? (ownClient ??= adminClient(patientFetch) as unknown as PhotoRouteClient);
  const hints = hintsFor(resolvedClient);
  const width = request ? widthOf(request) : null;
  const ifNoneMatch = request?.headers.get("if-none-match") ?? null;
  const urlHint = request ? new URL(request.url).searchParams.get("v") : null;
  const known = hints.get(itemId);
  const candidateHint = urlHint && isSafePath(urlHint) ? urlHint : (known?.path ?? null);
  const sizedOf = (path: string) => {
    if (known?.path !== path) return undefined;
    if (known.sized === false && known.sizedAt !== undefined && Date.now() - known.sizedAt >= UNSIZED_TTL_MS) {
      return undefined;
    }
    return known.sized;
  };
  const keptCopy = (path: string) => (width !== null && known?.path === path ? known.copies?.get(width) : undefined);

  // Start the row check and, when we already know a safe path hint (and it will not 304, and no copy of it is kept), the
  // download side by side.
  // Bytes are never sent before the row check passes and confirms the exact redacted_path; otherwise the download is
  // cancelled and its bytes are dropped.
  const rowPromise = readRow(itemId, resolvedClient, !candidateHint && !ifNoneMatch);
  const prefetched =
    candidateHint && !keptCopy(candidateHint) && !ifNoneMatch?.includes(etagOf(candidateHint, width))
      ? startFetch(candidateHint, width, sizedOf(candidateHint), resolvedClient)
      : null;

  const row = await rowPromise;
  if (
    !row ||
    row.status !== "stored" ||
    row.deleted_at !== null ||
    row.photo_status !== "approved" ||
    typeof row.redacted_path !== "string" ||
    row.redacted_path.length === 0
  ) {
    prefetched?.cancel();
    hints.delete(itemId);
    return notFoundResponse();
  }
  const redactedPath = row.redacted_path;

  // Every covered copy has a file name of its own, so the name says whether the photo is still the same.
  const etag = etagOf(row.redacted_path, width);
  if (ifNoneMatch?.includes(etag)) {
    prefetched?.cancel();
    rememberHint(hints, itemId, {
      path: redactedPath,
      sized: sizedOf(redactedPath),
      sizedAt: known?.path === redactedPath ? known.sizedAt : undefined,
    });
    return new Response(null, { status: 304, headers: { "Cache-Control": KEEP, ETag: etag } });
  }

  try {
    const kept = keptCopy(redactedPath);
    const early = !kept && candidateHint === redactedPath ? prefetched : null;
    if (!early) prefetched?.cancel();
    const fetched = kept
      ? { photo: kept, ready: true }
      : await (early ?? startFetch(redactedPath, width, sizedOf(redactedPath), resolvedClient)).result;
    if (fetched === null) {
      hints.delete(itemId);
      return notFoundResponse();
    }
    const nextSized = width === null ? sizedOf(redactedPath) : fetched.ready;
    rememberHint(hints, itemId, {
      path: redactedPath,
      sized: nextSized,
      sizedAt: nextSized === false ? Date.now() : undefined,
    });
    if (width !== null && fetched.ready && !kept) keepCopy(hints, itemId, width, fetched.photo);

    const bytes = await finalizeFetched(fetched, width);

    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "image/webp",
        "Cache-Control": KEEP,
        ETag: etag,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return notFoundResponse();
  }
}
