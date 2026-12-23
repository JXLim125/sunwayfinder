import { getPublicPhotoResponse } from "@/lib/photos/serve";

export async function GET(
  request: Request,
  context: { params: Promise<{ itemId: string }> }
): Promise<Response> {
  const { itemId } = await context.params;
  return getPublicPhotoResponse(itemId, undefined, request);
}
