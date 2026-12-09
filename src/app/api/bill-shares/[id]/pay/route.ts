// POST /api/bill-shares/:id/pay -> { share, order } (the last share moves the order to New)
// MockPay in real mode. Like /api/orders/:id/pay, it exists only with the mock payment provider:
// with any real provider it is 404 NOT_FOUND, so a client can never mark its own share paid.
import { connection } from "next/server";
import { errorResponse, handleApi } from "@/data/api-route";
import { paymentProvider } from "@/lib/env";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  await connection();
  if (paymentProvider() !== "mock") return errorResponse("NOT_FOUND");
  return handleApi(async (store) => store.payBillShare((await ctx.params).id));
}
