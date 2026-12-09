// POST /api/orders/:id/status { status } -> Order (400 BAD_TRANSITION when not allowed). Staff with `orders`.
import { handleStaffApi, parseOrderStatus, readBody } from "@/data/api-route";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleStaffApi(request, "orders", async (store) => {
    const body = await readBody(request);
    return store.updateOrderStatus((await ctx.params).id, parseOrderStatus(body.status));
  });
}
