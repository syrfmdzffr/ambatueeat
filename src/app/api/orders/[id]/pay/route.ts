// POST /api/orders/:id/pay -> Order (PendingPayment -> New)
// Dev convenience for the mock payment provider only. With any real provider this route does
// not exist (404 NOT_FOUND), so a client can never mark its own order paid.
// TODO(plan 2): ToyyibPay callback verifies bill status server-side
import { connection } from "next/server";
import { errorResponse, handleApi } from "@/data/api-route";
import { paymentProvider } from "@/lib/env";

export async function POST(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  await connection();
  if (paymentProvider() !== "mock") return errorResponse("NOT_FOUND");
  return handleApi(async (store) => store.markOrderPaid((await ctx.params).id));
}
