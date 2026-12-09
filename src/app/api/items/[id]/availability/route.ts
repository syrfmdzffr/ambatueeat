// PUT /api/items/:id/availability { available: boolean } -> { ok: true }
// TODO(plan 4): staff auth. Until then any client can mark items sold out.
import { handleApi, readBody, requireBoolean } from "@/data/api-route";

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    await store.setItemAvailable((await ctx.params).id, requireBoolean(body, "available"));
  });
}
