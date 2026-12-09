// POST /api/orders/:id/status { status } -> Order (400 BAD_TRANSITION when not allowed)
// TODO(plan 4): staff auth
import { handleApi, parseOrderStatus, readBody } from "@/data/api-route";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    return store.updateOrderStatus((await ctx.params).id, parseOrderStatus(body.status));
  });
}
