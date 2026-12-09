// @vitest-environment node
// The ToyyibPay bill and callback routes against a PrismaStore on a temp SQLite copy.
// ToyyibPay itself is a fake fetch: no test makes a network call.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerStore } from "@/data/server-store";
import type { BillShare, Order } from "@/domain/types";
import { createTestDatabases } from "@/test/sqlite-db";

const h = vi.hoisted(() => {
  /** Fake ToyyibPay: bills by code, and every request it got. */
  const bills = new Map<string, { ref: string; amountSen: number; status: string }>();
  const requests: { path: string; form: URLSearchParams }[] = [];
  const fetchFn = async (url: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = new URL(String(url)).pathname;
    const form = new URLSearchParams(String(init?.body ?? ""));
    requests.push({ path, form });
    if (path === "/index.php/api/createBill") {
      const code = `bill${bills.size + 1}`;
      bills.set(code, {
        ref: form.get("billExternalReferenceNo") ?? "",
        amountSen: Number(form.get("billAmount")),
        status: "2",
      });
      return Response.json([{ BillCode: code }]);
    }
    if (path === "/index.php/api/getBillTransactions") {
      const b = bills.get(form.get("billCode") ?? "");
      if (!b) return Response.json([]);
      return Response.json([
        {
          billpaymentStatus: b.status,
          billpaymentAmount: (b.amountSen / 100).toFixed(2),
          billExternalReferenceNo: b.ref,
        },
      ]);
    }
    return new Response("not found", { status: 404 });
  };
  return { bills, requests, fetchFn, store: null as ServerStore | null };
});

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/data/server-store", () => ({
  getServerStore: async () => {
    if (!h.store) throw new Error("no test store");
    return h.store;
  },
}));
vi.mock("@/payments/toyyibpay-server", async () => {
  const { ToyyibPayApi } = await import("@/payments/toyyibpay");
  return {
    getToyyibPayApi: () =>
      new ToyyibPayApi(
        {
          baseUrl: "https://dev.toyyibpay.com",
          secretKey: "test-secret",
          categoryCode: "cat-test",
          publicBaseUrl: "https://eat.example.test",
        },
        h.fetchFn as typeof fetch,
      ),
  };
});

import { PrismaStore } from "@/data/prisma-store";
import * as billRoute from "./bill/route";
import * as callbackRoute from "./callback/route";

const dbs = createTestDatabases("ambatueeat-toyyib-");
/** The database client behind h.store, for rows no store method writes. */
let client: ReturnType<typeof dbs.freshClient>;

beforeAll(() => dbs.setup(), 60_000);
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
  vi.stubEnv("DATABASE_URL", "file:./unused-by-tests.db");
  vi.stubEnv("PAYMENT_PROVIDER", "toyyibpay");
  h.bills.clear();
  h.requests.length = 0;
  client = dbs.freshClient();
  h.store = new PrismaStore(client, { bus: { publish() {}, subscribe: () => () => {} } });
});
afterEach(async () => {
  vi.unstubAllEnvs();
  h.store = null;
  await dbs.disconnectAll();
});
afterAll(() => dbs.cleanup());

/** A PendingPayment order split by item between Aina and Nabil (two shares). */
async function pendingOrder(): Promise<{ order: Order; shares: BillShare[]; tableToken: string }> {
  const store = h.store!;
  const table = (await store.listTables()).find((t) => t.status === "Available")!;
  const session = await store.openSession(table.id);
  const aina = await store.joinSession(session.id, "Aina");
  const nabil = await store.joinSession(session.id, "Nabil");
  await store.setCartLine(session.id, aina.id, "item-nasi-lemak-ayam", 1);
  await store.setCartLine(session.id, nabil.id, "item-teh-tarik", 2);
  const order = await store.createOrder(session.id);
  const shares = await store.setBillShares(order.id, "byItem");
  expect(shares).toHaveLength(2);
  return { order, shares, tableToken: table.qrToken };
}

function postBill(body: unknown): Promise<Response> {
  return billRoute.POST(
    new Request("http://localhost/api/payments/toyyibpay/bill", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

function postCallback(fields: Record<string, string>): Promise<Response> {
  return callbackRoute.POST(
    new Request("http://localhost/api/payments/toyyibpay/callback", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    }),
  );
}

/** What ToyyibPay posts after a payment; status and amount are claims, never trusted. */
function callbackFor(billcode: string, shareId: string, status = "1") {
  return { refno: "TP-1", status, reason: "Approved", billcode, order_id: shareId, amount: "1.00", transaction_time: "2026-12-09 19:42:00" };
}

const createBillCalls = () => h.requests.filter((r) => r.path === "/index.php/api/createBill").length;

async function billCodeFor(share: BillShare, tableToken: string): Promise<string> {
  const res = await postBill({ shareId: share.id, tableToken });
  expect(res.status).toBe(200);
  return (await h.store!.getBillShare(share.id))!.billCode!;
}

describe("POST /api/payments/toyyibpay/bill", () => {
  it("bill route creates one bill per share and reuses it", async () => {
    const { shares, tableToken } = await pendingOrder();
    const first = await postBill({ shareId: shares[0].id, tableToken });
    expect(first.status).toBe(200);
    const { url } = await first.json();
    expect(url).toBe("https://dev.toyyibpay.com/bill1");
    const second = await postBill({ shareId: shares[0].id, tableToken });
    expect(await second.json()).toEqual({ url });
    expect(createBillCalls()).toBe(1);
    expect((await h.store!.getBillShare(shares[0].id))!.billCode).toBe("bill1");

    const form = h.requests[0].form;
    expect(form.get("billAmount")).toBe(String(shares[0].amountSen));
    expect(form.get("billExternalReferenceNo")).toBe(shares[0].id);
    expect(form.get("billReturnUrl")).toBe(
      `https://eat.example.test/t/${tableToken}/bill?share=${shares[0].id}`,
    );
    expect(form.get("billCallbackUrl")).toBe("https://eat.example.test/api/payments/toyyibpay/callback");
  });

  it("two bill requests at once answer the same payment page", async () => {
    const { shares, tableToken } = await pendingOrder();
    const [a, b] = await Promise.all([
      postBill({ shareId: shares[0].id, tableToken }),
      postBill({ shareId: shares[0].id, tableToken }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const [first, second] = [await a.json(), await b.json()];
    expect(second).toEqual(first);
    const saved = (await h.store!.getBillShare(shares[0].id))!.billCode!;
    expect(first).toEqual({ url: `https://dev.toyyibpay.com/${saved}` });
    expect(createBillCalls()).toBeLessThanOrEqual(2);
  });

  it("bill route refuses a 0-sen share without calling ToyyibPay", async () => {
    const { shares, tableToken } = await pendingOrder();
    // setBillShares pays 0-sen shares at once; this guards against an unpaid one anyway.
    await client.billShare.update({ where: { id: shares[0].id }, data: { amountSen: 0 } });
    const res = await postBill({ shareId: shares[0].id, tableToken });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "BAD_REQUEST" });
    expect(createBillCalls()).toBe(0);
  });

  it("a bill in progress locks the split", async () => {
    const { order, shares, tableToken } = await pendingOrder();
    await billCodeFor(shares[0], tableToken);
    await expect(h.store!.setBillShares(order.id, "equal")).rejects.toMatchObject({ code: "SPLIT_LOCKED" });
    expect(await h.store!.listBillShares(order.id)).toEqual(shares);
  });

  it("bill route refuses a paid share and a token from another table", async () => {
    const { shares, tableToken } = await pendingOrder();
    const other = (await h.store!.listTables()).find((t) => t.qrToken !== tableToken)!;
    const wrongTable = await postBill({ shareId: shares[0].id, tableToken: other.qrToken });
    expect(wrongTable.status).toBe(404);
    const unknownToken = await postBill({ shareId: shares[0].id, tableToken: "nope" });
    expect(unknownToken.status).toBe(404);

    const code = await billCodeFor(shares[1], tableToken);
    h.bills.get(code)!.status = "1";
    expect((await postCallback(callbackFor(code, shares[1].id))).status).toBe(200);
    const paid = await postBill({ shareId: shares[1].id, tableToken });
    expect(paid.status).toBe(400);
    expect(await paid.json()).toEqual({ error: "BAD_TRANSITION" });

    const unknown = await postBill({ shareId: "share-nope", tableToken });
    expect(unknown.status).toBe(404);
    const malformed = await postBill({ shareId: 7, tableToken });
    expect(malformed.status).toBe(400);
    expect(createBillCalls()).toBe(1);
  });
});

describe("POST /api/payments/toyyibpay/callback", () => {
  it("callback pays a verified share and the last share sends the order to the kitchen", async () => {
    const { order, shares, tableToken } = await pendingOrder();
    const [a, b] = await Promise.all(shares.map((s) => billCodeFor(s, tableToken)));

    h.bills.get(a)!.status = "1";
    const first = await postCallback(callbackFor(a, shares[0].id));
    expect(first.status).toBe(200);
    expect(await first.text()).toBe("OK");
    expect((await h.store!.getBillShare(shares[0].id))!.paidAt).not.toBeNull();
    expect((await h.store!.getOrder(order.id))!.status).toBe("PendingPayment");

    h.bills.get(b)!.status = "1";
    expect((await postCallback(callbackFor(b, shares[1].id))).status).toBe(200);
    expect((await h.store!.getOrder(order.id))!.status).toBe("New");
  });

  it("callback does not pay when ToyyibPay says the bill is unpaid", async () => {
    const { order, shares, tableToken } = await pendingOrder();
    const code = await billCodeFor(shares[0], tableToken);
    // The posted status claims success; ToyyibPay's own record says pending.
    const res = await postCallback(callbackFor(code, shares[0].id, "1"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "UNVERIFIED" });
    expect((await h.store!.getBillShare(shares[0].id))!.paidAt).toBeNull();
    expect((await h.store!.getOrder(order.id))!.status).toBe("PendingPayment");

    // Paid, but for another amount: still not ours.
    h.bills.get(code)!.status = "1";
    h.bills.get(code)!.amountSen = 1;
    expect((await postCallback(callbackFor(code, shares[0].id))).status).toBe(400);
    expect((await h.store!.getBillShare(shares[0].id))!.paidAt).toBeNull();
  });

  it("callback ignores a bill code that is not the share's", async () => {
    const { order, shares, tableToken } = await pendingOrder();
    const a = await billCodeFor(shares[0], tableToken);
    h.bills.get(a)!.status = "1";
    const verifyCalls = () => h.requests.filter((r) => r.path === "/index.php/api/getBillTransactions").length;

    const mismatch = await postCallback(callbackFor(a, shares[1].id));
    expect(mismatch.status).toBe(404);
    const unknown = await postCallback(callbackFor("someone-elses-bill", shares[0].id));
    expect(unknown.status).toBe(404);
    const missing = await postCallback({ billcode: a });
    expect(missing.status).toBe(400);

    expect(verifyCalls()).toBe(0);
    for (const s of shares) expect((await h.store!.getBillShare(s.id))!.paidAt).toBeNull();
    expect((await h.store!.getOrder(order.id))!.status).toBe("PendingPayment");
  });

  it("a repeated callback is a no-op", async () => {
    const { shares, tableToken } = await pendingOrder();
    const code = await billCodeFor(shares[0], tableToken);
    h.bills.get(code)!.status = "1";
    expect((await postCallback(callbackFor(code, shares[0].id))).status).toBe(200);
    const paidAt = (await h.store!.getBillShare(shares[0].id))!.paidAt;
    expect(paidAt).not.toBeNull();
    const again = await postCallback(callbackFor(code, shares[0].id));
    expect(again.status).toBe(200);
    expect(await again.text()).toBe("OK");
    expect((await h.store!.getBillShare(shares[0].id))!.paidAt).toBe(paidAt);
  });

  it("two callbacks at once pay the share once and both answer OK", async () => {
    const { shares, tableToken } = await pendingOrder();
    const code = await billCodeFor(shares[0], tableToken);
    h.bills.get(code)!.status = "1";
    const results = await Promise.all([
      postCallback(callbackFor(code, shares[0].id)),
      postCallback(callbackFor(code, shares[0].id)),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect((await h.store!.getBillShare(shares[0].id))!.paidAt).not.toBeNull();
  });
});

describe("provider gate", () => {
  it("both routes 404 when PAYMENT_PROVIDER=mock", async () => {
    const { shares, tableToken } = await pendingOrder();
    for (const provider of ["mock", ""]) {
      vi.stubEnv("PAYMENT_PROVIDER", provider);
      const bill = await postBill({ shareId: shares[0].id, tableToken });
      expect(bill.status).toBe(404);
      expect(await bill.json()).toEqual({ error: "NOT_FOUND" });
      const cb = await postCallback(callbackFor("bill1", shares[0].id));
      expect(cb.status).toBe(404);
    }
    expect(h.requests).toHaveLength(0);
  });

  it("both routes 404 in demo mode", async () => {
    const { shares, tableToken } = await pendingOrder();
    vi.stubEnv("DATABASE_URL", undefined);
    expect((await postBill({ shareId: shares[0].id, tableToken })).status).toBe(404);
    expect((await postCallback(callbackFor("bill1", shares[0].id))).status).toBe(404);
    expect(h.requests).toHaveLength(0);
  });
});
