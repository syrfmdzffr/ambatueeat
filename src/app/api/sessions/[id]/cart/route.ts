// PUT /api/sessions/:id/cart { participantId, itemId, qty, remarks? } -> { ok: true }   (qty 0 removes)
import { handleApi, optionalString, readBody, requireQty, requireString } from "@/data/api-route";

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    await store.setCartLine(
      (await ctx.params).id,
      requireString(body, "participantId"),
      requireString(body, "itemId"),
      requireQty(body, "qty"),
      optionalString(body, "remarks"),
    );
  });
}
