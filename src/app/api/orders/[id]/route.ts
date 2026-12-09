// GET /api/orders/:id -> Order, or 404 { error: "NOT_FOUND" }
import { handleApi } from "@/data/api-route";
import { StoreError } from "@/data/store";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => {
    const { id } = await ctx.params;
    const order = await store.getOrder(id);
    if (!order) throw new StoreError("NOT_FOUND", `order ${id}`);
    return order;
  });
}
