// GET /api/orders/:id/shares                   -> BillShare[] (split order; [] when none)
// PUT /api/orders/:id/shares { method, payerId? } -> BillShare[] (replaces the split)
import { handleApi, optionalString, parseSplitMethod, readBody } from "@/data/api-route";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => store.listBillShares((await ctx.params).id));
}

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    const method = parseSplitMethod(body.method);
    return store.setBillShares((await ctx.params).id, method, optionalString(body, "payerId"));
  });
}
