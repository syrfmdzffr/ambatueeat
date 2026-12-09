// GET /api/orders/:id/shares                   -> BillShare[] (split order; [] when none)
// PUT /api/orders/:id/shares { method, payerId? } -> BillShare[] (replaces the split)
// Both need a staff cookie holding `orders`, or `?table=<qrToken>` of the order's own table
// (the diner's bill page sends it from its URL): 401 with neither, 404 for any other table or order.
import { handleOrderScopedApi, optionalString, parseSplitMethod, readBody } from "@/data/api-route";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx): Promise<Response> {
  const orderId = async () => (await ctx.params).id;
  return handleOrderScopedApi(request, orderId, async (store) => store.listBillShares(await orderId()));
}

export async function PUT(request: Request, ctx: Ctx): Promise<Response> {
  const orderId = async () => (await ctx.params).id;
  return handleOrderScopedApi(request, orderId, async (store) => {
    const body = await readBody(request);
    const method = parseSplitMethod(body.method);
    return store.setBillShares(await orderId(), method, optionalString(body, "payerId"));
  });
}
