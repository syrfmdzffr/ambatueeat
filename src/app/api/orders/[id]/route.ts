// GET /api/orders/:id -> Order, or 404 { error: "NOT_FOUND" }. Staff with `orders`.
import { handleStaffApi } from "@/data/api-route";
import { StoreError } from "@/data/store";

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleStaffApi(request, "orders", async (store) => {
    const { id } = await ctx.params;
    const order = await store.getOrder(id);
    if (!order) throw new StoreError("NOT_FOUND", `order ${id}`);
    return order;
  });
}
