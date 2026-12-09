import { describe, expect, it } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import { MockPay } from "./mock-pay";
import { createPaymentProvider, type PaymentProvider } from "./provider";
import { ToyyibPayClient } from "./toyyibpay-client";

async function orderWithOneShare() {
  const store = new BrowserStore({ storage: null });
  const table = (await store.listTables()).find((t) => t.status === "Available")!;
  const session = await store.openSession(table.id);
  const me = await store.joinSession(session.id, "Aina");
  await store.setCartLine(session.id, me.id, "item-nasi-lemak-ayam", 1);
  const order = await store.createOrder(session.id);
  const [share] = await store.setBillShares(order.id, "byItem");
  return { store, table, order, share };
}

describe("MockPay", () => {
  it("MockPay pays the share and returns the order", async () => {
    const { store, table, order, share } = await orderWithOneShare();
    const pay: PaymentProvider = new MockPay(store);
    const result = await pay.startSharePayment(share, { tableToken: table.qrToken });
    expect(result.kind).toBe("paid");
    if (result.kind !== "paid") return;
    expect(result.share.id).toBe(share.id);
    expect(result.share.paidAt).not.toBeNull();
    expect(result.order.id).toBe(order.id);
    expect(result.order.status).toBe("New");
    expect((await store.getOrder(order.id))!.status).toBe("New");
  });

  it("createPaymentProvider picks the provider by kind", async () => {
    const store = new BrowserStore({ storage: null });
    expect(createPaymentProvider("mock", store)).toBeInstanceOf(MockPay);
    expect(createPaymentProvider("toyyibpay", store)).toBeInstanceOf(ToyyibPayClient);
    expect(createPaymentProvider("mock", store).kind).toBe("mock");
    expect(createPaymentProvider("toyyibpay", store).kind).toBe("toyyibpay");
  });
});

describe("ToyyibPayClient", () => {
  it("asks the server for a bill and redirects to it", async () => {
    const { share, table } = await orderWithOneShare();
    const calls: { url: string; init?: RequestInit }[] = [];
    const fetchFn = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return Response.json({ url: "https://dev.toyyibpay.com/abc123" });
    }) as typeof fetch;
    const result = await new ToyyibPayClient(fetchFn).startSharePayment(share, { tableToken: table.qrToken });
    expect(result).toEqual({ kind: "redirect", url: "https://dev.toyyibpay.com/abc123" });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("/api/payments/toyyibpay/bill");
    expect(calls[0].init?.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ shareId: share.id, tableToken: table.qrToken });
  });

  it("rebuilds a StoreError from the server's error code", async () => {
    const { share, table } = await orderWithOneShare();
    const fetchFn = (async () => Response.json({ error: "BAD_TRANSITION" }, { status: 400 })) as typeof fetch;
    await expect(
      new ToyyibPayClient(fetchFn).startSharePayment(share, { tableToken: table.qrToken }),
    ).rejects.toMatchObject({ name: "StoreError", code: "BAD_TRANSITION" });
  });
});
