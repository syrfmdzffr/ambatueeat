// POST /api/payments/toyyibpay/bill { shareId, tableToken } -> { url }
// Real mode with PAYMENT_PROVIDER=toyyibpay only (404 NOT_FOUND otherwise). Creates one ToyyibPay
// bill per share (reused on the next Pay; when two requests race, the first saved bill wins and
// both answer it) and answers its payment page. A saved bill locks the split (SPLIT_LOCKED). This never marks anything
// paid: only the callback does, after checking the bill with ToyyibPay.
import { connection } from "next/server";
import { errorResponse, handleApi, readBody, requireString } from "@/data/api-route";
import { StoreError } from "@/data/store";
import { paymentProvider } from "@/lib/env";
import { getToyyibPayApi } from "@/payments/toyyibpay-server";

export async function POST(request: Request): Promise<Response> {
  await connection();
  if (paymentProvider() !== "toyyibpay") return errorResponse("NOT_FOUND");
  return handleApi(async (store) => {
    const body = await readBody(request);
    const shareId = requireString(body, "shareId");
    const tableToken = requireString(body, "tableToken");

    const share = await store.getBillShare(shareId);
    if (!share) throw new StoreError("NOT_FOUND", `share ${shareId}`);
    if (share.paidAt) throw new StoreError("BAD_TRANSITION", "share already paid");
    // setBillShares pays 0-sen shares at once; ToyyibPay cannot bill nothing anyway.
    if (share.amountSen <= 0) throw new StoreError("BAD_REQUEST", "nothing to pay");
    const order = await store.getOrder(share.orderId);
    if (!order) throw new StoreError("NOT_FOUND", `order ${share.orderId}`);
    if (order.status !== "PendingPayment") throw new StoreError("BAD_TRANSITION", "order is not awaiting payment");
    // The return URL goes to this table's page only: no redirect to another table.
    const table = await store.getTableByToken(tableToken);
    if (!table || table.id !== order.tableId) throw new StoreError("NOT_FOUND", "table");

    const api = getToyyibPayApi();
    if (share.billCode) return { url: api.paymentUrl(share.billCode) };

    const base = api.publicBaseUrl;
    const { billCode, paymentUrl } = await api.createBill({
      amountSen: share.amountSen,
      billName: `AmbatueEat ${order.id}`,
      billDescription: `Bill share for order ${order.id}`,
      externalRef: share.id,
      returnUrl: `${base}/t/${encodeURIComponent(table.qrToken)}/bill?share=${encodeURIComponent(share.id)}`,
      callbackUrl: `${base}/api/payments/toyyibpay/callback`,
    });
    // Another request may have saved a bill for this share meanwhile: answer the saved one, so
    // the diner never pays a bill the callback would not recognise.
    const saved = await store.setShareBillCode(share.id, billCode);
    return { url: saved === billCode ? paymentUrl : api.paymentUrl(saved) };
  });
}
