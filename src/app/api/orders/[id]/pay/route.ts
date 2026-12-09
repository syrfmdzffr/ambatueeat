// POST /api/orders/:id/pay -> Order (PendingPayment -> New)
import { handleApi } from "@/data/api-route";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => store.markOrderPaid((await ctx.params).id));
}
