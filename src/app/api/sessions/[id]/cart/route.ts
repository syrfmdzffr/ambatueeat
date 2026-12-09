// PUT /api/sessions/:id/cart { participantId, itemId, qty 0-99, remarks? (<= 200 chars) } -> { ok: true }   (qty 0 removes)
import { handleApi, optionalRemarks, readBody, requireQty, requireString } from "@/data/api-route";

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    await store.setCartLine(
      (await ctx.params).id,
      requireString(body, "participantId"),
      requireString(body, "itemId"),
      requireQty(body, "qty"),
      optionalRemarks(body, "remarks"),
    );
  });
}
