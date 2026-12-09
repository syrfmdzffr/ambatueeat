// POST /api/payments/toyyibpay/callback (form: refno, status, reason, billcode, order_id, amount, ...)
// ToyyibPay calls this after a payment. Real mode with PAYMENT_PROVIDER=toyyibpay only (404 otherwise).
// The posted status and amount are never trusted: the share is paid only when the bill code is the
// one we saved on that share, order_id is that share's id, and ToyyibPay's getBillTransactions shows
// the bill paid for the share's exact amount. Answers 200 "OK" when the share is (now) paid,
// 400 UNVERIFIED when ToyyibPay does not confirm it, 404 for a bill that is not ours.
import { connection } from "next/server";
import { errorResponse, handleApi } from "@/data/api-route";
import { StoreError, isStoreError } from "@/data/store";
import { paymentProvider } from "@/lib/env";
import { ToyyibPayError, isBillPaid, isValidBillCode } from "@/payments/toyyibpay";
import { getToyyibPayApi } from "@/payments/toyyibpay-server";

const ok = () => new Response("OK", { status: 200, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
const fail = (error: string, status: number) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  await connection();
  if (paymentProvider() !== "toyyibpay") return errorResponse("NOT_FOUND");
  return handleApi(async (store) => {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      throw new StoreError("BAD_REQUEST", "body is not a form");
    }
    const billCode = form.get("billcode");
    const shareId = form.get("order_id");
    if (typeof billCode !== "string" || typeof shareId !== "string" || !billCode || !shareId)
      throw new StoreError("BAD_REQUEST", "billcode and order_id are required");
    if (!isValidBillCode(billCode)) throw new StoreError("NOT_FOUND", "bill");

    const share = await store.findShareByBillCode(billCode);
    if (!share || share.id !== shareId) throw new StoreError("NOT_FOUND", "bill");
    const saved = await store.getBillShare(share.id);
    if (!saved || saved.billCode !== billCode) throw new StoreError("NOT_FOUND", "bill");
    if (saved.paidAt) return ok(); // a repeated callback

    let paid: boolean;
    try {
      paid = isBillPaid(await getToyyibPayApi().getBillTransactions(billCode), {
        shareId: saved.id,
        amountSen: saved.amountSen,
      });
    } catch (e) {
      if (!(e instanceof ToyyibPayError)) throw e;
      console.error("[toyyibpay] could not verify bill:", e.message);
      return fail("UPSTREAM", 502);
    }
    if (!paid) return fail("UNVERIFIED", 400);

    try {
      await store.payBillShare(saved.id);
    } catch (e) {
      if (!isStoreError(e, "BAD_TRANSITION")) throw e;
      // A concurrent duplicate callback paid it first; or the order left PendingPayment (cancelled)
      // after the diner paid, which needs a manual refund.
      const now = await store.getBillShare(saved.id);
      if (!now?.paidAt) console.warn("[toyyibpay] verified payment for a share that cannot be paid; refund needed:", saved.id);
    }
    return ok();
  });
}
