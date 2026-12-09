// PUT /api/items/:id/availability { available: boolean } -> { ok: true }. Staff with `menu`.
import { handleStaffApi, readBody, requireBoolean } from "@/data/api-route";

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleStaffApi(request, "menu", async (store) => {
    const body = await readBody(request);
    await store.setItemAvailable((await ctx.params).id, requireBoolean(body, "available"));
  });
}
