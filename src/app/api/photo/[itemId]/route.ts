import { secondsToWait } from "@/lib/photos/limit";
import { getPublicPhotoResponse } from "@/lib/photos/serve";
import { networkAddress } from "@/lib/supabase/server";

export async function GET(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
): Promise<Response> {
  const wait = secondsToWait(await networkAddress());
  if (wait > 0) {
    return new Response(null, { status: 429, headers: { "Retry-After": String(wait), "Cache-Control": "no-store" } });
  }
  const { itemId } = await context.params;
  return getPublicPhotoResponse(itemId, undefined, request);
}
