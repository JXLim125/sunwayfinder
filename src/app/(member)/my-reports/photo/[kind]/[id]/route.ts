import { getProfile } from "@/lib/auth";
import { widthOf } from "@/lib/photos/address";
import { inWidth, readSizedRedactedPhoto } from "@/lib/photos/serve";
import { readPhoto } from "@/lib/photos/store";
import { adminClient } from "@/lib/supabase/admin";
import { isUuid } from "../../../../member-helpers";

interface PhotoRow {
  reporter_id: string;
  deleted_at: string | null;
  photo_path?: string | null;
  photo_status?: string;
  redacted_path?: string | null;
}

const nothing = () => new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });

/**
 * The photo of an own report. A lost one is the photo itself. A found one is only the covered copy, because the
 * finder may not look up the private details of the owner again. Anybody else gets the same answer as for no photo.
 */
export async function GET(request: Request, { params }: { params: Promise<{ kind: string; id: string }> }): Promise<Response> {
  const { kind, id } = await params;
  if ((kind !== "lost" && kind !== "found") || !isUuid(id)) return nothing();
  const me = await getProfile();
  if (!me) return nothing();

  // With the secret key, because students cannot read `items`. So the owner is checked here.
  const db = adminClient();
  const { data } =
    kind === "lost"
      ? await db.from("lost_reports").select("reporter_id, deleted_at, photo_path").eq("id", id).maybeSingle()
      : await db.from("items").select("reporter_id, deleted_at, photo_status, redacted_path").eq("id", id).maybeSingle();
  const row = data as PhotoRow | null;
  if (!row || row.reporter_id !== me.id || row.deleted_at !== null) return nothing();
  const path = kind === "lost" ? row.photo_path : row.photo_status === "approved" ? row.redacted_path : null;
  if (!path) return nothing();

  try {
    const width = widthOf(request);
    const photo =
      kind === "found"
        ? await readSizedRedactedPhoto(path, width, db)
        : await inWidth(await readPhoto("lost", path, db), width);
    if (!photo) return nothing();
    return new Response(new Uint8Array(photo), {
      headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return nothing();
  }
}
