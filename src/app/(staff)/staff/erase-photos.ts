import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deletePhotos, PHOTO_BUCKETS, type DeletingClient } from "@/lib/photos/store";
import { adminClient } from "@/lib/supabase/admin";

export type EraseClient = Pick<SupabaseClient, "from"> & DeletingClient;

/**
 * Erases every photo that no row points to any more. The database puts them in `photos_to_erase`
 * when a photo gets a new copy, a student withdraws a report, a claim ends, or staff delete the line of a delete in
 * History. A delete by staff keeps the photo for them. The file goes first and its queue row after it, so what
 * fails is tried again the next time. Check the role before you call this. Never throws.
 */
export async function eraseQueuedPhotos(client: EraseClient = adminClient()): Promise<boolean> {
  const { data, error } = await client.from("photos_to_erase").select("bucket, path").limit(500);
  if (error) {
    console.error("Could not read the photos to erase", error.message);
    return false;
  }
  let allErased = true;
  for (const bucket of PHOTO_BUCKETS) {
    const paths = data.filter((row) => row.bucket === bucket).map((row) => row.path as string);
    // In parts: the paths go into the address of the request that clears the queue, and each redacted path expands to 4 files.
    const step = bucket === "redacted" ? 12 : 50;
    for (let i = 0; i < paths.length; i += step) {
      const part = paths.slice(i, i + step);
      try {
        await deletePhotos(bucket, part, client);
        const { error: queueError } = await client
          .from("photos_to_erase")
          .delete()
          .eq("bucket", bucket)
          .in("path", part);
        if (queueError) throw new Error(queueError.message);
      } catch (cause) {
        console.error(`Could not erase photos in ${bucket}`, cause);
        allErased = false;
      }
    }
  }
  return allErased;
}
