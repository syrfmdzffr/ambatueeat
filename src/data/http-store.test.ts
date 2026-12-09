// @vitest-environment node
// Runs the shared DataStore contract against HttpStore, with fetch stubbed to call the
// real /api route handlers in-process, backed by a PrismaStore on a temp SQLite copy.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabases } from "@/test/sqlite-db";
import { TEST_SESSION_SECRET, staffCookie } from "@/test/staff-cookie";
import type { DataStore } from "./store";

const server = vi.hoisted(() => ({ store: null as DataStore | null, calls: 0 }));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("./server-store", () => ({
  getServerStore: async () => {
    server.calls++;
    if (!server.store) throw new Error("no test store");
    return server.store;
  },
}));

import { dispatchApi } from "@/test/api-router";
import { HttpStore } from "./http-store";
import { PrismaStore } from "./prisma-store";
import { runStoreContract } from "./store.contract";

/**
 * The session cookie routeFetch adds, as the browser would once signed in: "owner" signs every
 * request as the current first Owner in the server database (the contract promotes and demotes
 * Owners, and the role is re-read on each request), a cookie string is sent as is, null sends none.
 */
const browser = { cookie: "owner" as string | null };

async function cookieFor(setting: string): Promise<string> {
  if (setting !== "owner") return setting;
  const owner = await serverClient?.employee.findFirst({ where: { role: "Owner" }, orderBy: { name: "asc" } });
  return staffCookie(owner?.id ?? "emp-asyraf");
}

/**
 * A fetch that dispatches to the route handlers like the Next.js router would. Every request
 * carries the `browser.cookie` session unless it sets its own.
 */
async function routeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (!headers.has("cookie") && browser.cookie !== null) headers.set("cookie", await cookieFor(browser.cookie));
  return dispatchApi(new Request(new URL(String(input), "http://localhost"), { ...init, headers }));
}

const dbs = createTestDatabases("ambatueeat-http-");

beforeAll(() => dbs.setup(), 60_000);
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
  vi.stubEnv("DATABASE_URL", "file:./unused-by-tests.db");
  vi.stubEnv("PAYMENT_PROVIDER", undefined);
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  vi.stubGlobal("fetch", vi.fn(routeFetch));
  server.calls = 0;
  browser.cookie = "owner";
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  server.store = null;
  serverClient = null;
  await dbs.disconnectAll();
});
afterAll(() => dbs.cleanup());

/** The database client behind server.store. */
let serverClient: ReturnType<typeof dbs.freshClient> | null = null;

function useFreshServerStore(): void {
  serverClient = dbs.freshClient();
  server.store = new PrismaStore(serverClient, { bus: { publish() {}, subscribe: () => () => {} } });
}

runStoreContract(
  "HttpStore",
  async () => {
    useFreshServerStore();
    return new HttpStore();
  },
  {
    async setItemPrice(_store, itemId, priceSen) {
      await serverClient!.item.update({ where: { id: itemId }, data: { priceSen } });
    },
    // The store runs on the real clock, as the database was seeded on it.
    now: () => new Date(),
  },
);

const json = (body: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("API routes", () => {
  it("refuse to run in demo mode, without touching the server store", async () => {
    useFreshServerStore();
    vi.stubEnv("DATABASE_URL", undefined);
    const res = await routeFetch("/api/menu");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "NOT_FOUND" });
    const post = await routeFetch("/api/orders", json({ sessionId: "x" }));
    expect(post.status).toBe(404);
    expect(server.calls).toBe(0);
  });

  it("answer 400 BAD_REQUEST for malformed bodies and parameters", async () => {
    useFreshServerStore();
    const bad = async (path: string, init?: RequestInit) => {
      const res = await routeFetch(path, init);
      expect(res.status, path).toBe(400);
      expect(await res.json()).toEqual({ error: "BAD_REQUEST" });
    };
    await bad("/api/sessions", { method: "POST", body: "{not json" });
    await bad("/api/sessions", json({}));
    await bad("/api/sessions", json([]));
    await bad("/api/sessions/s1/participants", json({ displayName: 42 }));
    await bad("/api/sessions/s1/participants", json({ displayName: "   " }));
    await bad("/api/sessions/s1/participants", json({ displayName: "n".repeat(41) }));
    await bad("/api/sessions/s1/cart", { ...json({ participantId: "p", itemId: "i", qty: 100 }), method: "PUT" });
    await bad("/api/sessions/s1/cart", { ...json({ participantId: "p", itemId: "i", qty: 1.5 }), method: "PUT" });
    await bad("/api/sessions/s1/cart", {
      ...json({ participantId: "p", itemId: "i", qty: 1, remarks: "r".repeat(201) }),
      method: "PUT",
    });
    await bad("/api/items/i1/availability", { ...json({ available: "no" }), method: "PUT" });
    await bad("/api/sessions/s1/cart", { ...json({ participantId: "p", itemId: "i", qty: -1 }), method: "PUT" });
    await bad("/api/sessions/s1/cart", { ...json({ participantId: "p", itemId: "i", qty: "2" }), method: "PUT" });
    await bad("/api/sessions/s1/cart", { ...json({ participantId: "p", itemId: "i", qty: 1, remarks: 5 }), method: "PUT" });
    await bad("/api/orders", json({ sessionId: "s1", promoCode: 10 }));
    await bad("/api/orders/A-001/status", json({ status: "Bogus" }));
    await bad("/api/orders?status=Bogus");
    await bad("/api/orders?since=yesterday");
    await bad("/api/promos");
    await bad("/api/orders/A-001/shares", { ...json({ method: "half" }), method: "PUT" });
    await bad("/api/orders/A-001/shares", { ...json({}), method: "PUT" });
    await bad("/api/orders/A-001/shares", { ...json({ method: "onePays", payerId: 7 }), method: "PUT" });
  });

  it("map StoreError codes to 400, NOT_FOUND to 404", async () => {
    useFreshServerStore();
    const res = await routeFetch("/api/orders/A-99999/pay", { method: "POST" });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "NOT_FOUND" });
    const [table] = await (await routeFetch("/api/tables")).json();
    const session = await (await routeFetch("/api/sessions", json({ tableId: table.id }))).json();
    const empty = await routeFetch("/api/orders", json({ sessionId: session.id }));
    expect(empty.status).toBe(400);
    expect(await empty.json()).toEqual({ error: "EMPTY_CART" });
  });

  it("refuse POST /api/orders/:id/pay unless PAYMENT_PROVIDER is mock", async () => {
    useFreshServerStore();
    const [table] = await (await routeFetch("/api/tables")).json();
    const session = await (await routeFetch("/api/sessions", json({ tableId: table.id }))).json();
    const p = await (await routeFetch(`/api/sessions/${session.id}/participants`, json({ displayName: "Aina" }))).json();
    const { items } = await (await routeFetch("/api/menu")).json();
    await routeFetch(`/api/sessions/${session.id}/cart`, {
      ...json({ participantId: p.id, itemId: items[0].id, qty: 1 }),
      method: "PUT",
    });
    const order = await (await routeFetch("/api/orders", json({ sessionId: session.id }))).json();
    const pay = () => routeFetch(`/api/orders/${order.id}/pay`, { method: "POST" });

    vi.stubEnv("PAYMENT_PROVIDER", "toyyibpay");
    const refused = await pay();
    expect(refused.status).toBe(404);
    expect(await refused.json()).toEqual({ error: "NOT_FOUND" });
    expect((await (await routeFetch(`/api/orders/${order.id}`)).json()).status).toBe("PendingPayment");

    vi.stubEnv("PAYMENT_PROVIDER", "mock");
    const paid = await pay();
    expect(paid.status).toBe(200);
    expect((await paid.json()).status).toBe("New");
  });

  it("refuse POST /api/bill-shares/:id/pay unless PAYMENT_PROVIDER is mock", async () => {
    useFreshServerStore();
    const [table] = await (await routeFetch("/api/tables")).json();
    const session = await (await routeFetch("/api/sessions", json({ tableId: table.id }))).json();
    const p = await (await routeFetch(`/api/sessions/${session.id}/participants`, json({ displayName: "Aina" }))).json();
    const { items } = await (await routeFetch("/api/menu")).json();
    await routeFetch(`/api/sessions/${session.id}/cart`, {
      ...json({ participantId: p.id, itemId: items[0].id, qty: 1 }),
      method: "PUT",
    });
    const order = await (await routeFetch("/api/orders", json({ sessionId: session.id }))).json();
    const split = await routeFetch(`/api/orders/${order.id}/shares`, { ...json({ method: "byItem" }), method: "PUT" });
    expect(split.status).toBe(200);
    const [share] = await split.json();
    const pay = () => routeFetch(`/api/bill-shares/${share.id}/pay`, { method: "POST" });

    vi.stubEnv("PAYMENT_PROVIDER", "toyyibpay");
    const refused = await pay();
    expect(refused.status).toBe(404);
    expect(await refused.json()).toEqual({ error: "NOT_FOUND" });
    expect((await (await routeFetch(`/api/orders/${order.id}/shares`)).json())[0].paidAt).toBeNull();
    // The order route cannot skip the shares either.
    vi.stubEnv("PAYMENT_PROVIDER", "mock");
    const skip = await routeFetch(`/api/orders/${order.id}/pay`, { method: "POST" });
    expect(await skip.json()).toEqual({ error: "SHARES_UNPAID" });

    const paid = await pay();
    expect(paid.status).toBe(200);
    const body = await paid.json();
    expect(body.share.paidAt).not.toBeNull();
    expect(body.order.status).toBe("New");
  });

  it("bill-share routes need the order's table token or a staff cookie", async () => {
    useFreshServerStore();
    const tables: { id: string; qrToken: string }[] = await (await routeFetch("/api/tables")).json();
    const t4 = tables.find((t) => t.id === "table-4")!;
    const t1 = tables.find((t) => t.id === "table-1")!;
    const session = await (await routeFetch("/api/sessions", json({ tableId: t4.id }))).json();
    const p = await (await routeFetch(`/api/sessions/${session.id}/participants`, json({ displayName: "Aina" }))).json();
    const { items } = await (await routeFetch("/api/menu")).json();
    await routeFetch(`/api/sessions/${session.id}/cart`, {
      ...json({ participantId: p.id, itemId: items[0].id, qty: 1 }),
      method: "PUT",
    });
    const order = await (await routeFetch("/api/orders", json({ sessionId: session.id }))).json();
    const shares = `/api/orders/${order.id}/shares`;
    const withToken = (token: string) => `${shares}?${new URLSearchParams({ table: token })}`;
    const put = (url: string) => routeFetch(url, { ...json({ method: "equal" }), method: "PUT" });
    expect((await put(withToken(t4.qrToken))).status).toBe(200);

    browser.cookie = null;
    const anon = await routeFetch(shares);
    expect(anon.status).toBe(401);
    expect(await anon.json()).toEqual({ error: "UNAUTHENTICATED" });
    const other = await routeFetch(withToken(t1.qrToken));
    expect(other.status).toBe(404);
    expect(await other.json()).toEqual({ error: "NOT_FOUND" });
    expect((await routeFetch(withToken("nope"))).status).toBe(404);
    const own = await routeFetch(withToken(t4.qrToken));
    expect(own.status).toBe(200);
    expect(Array.isArray(await own.json())).toBe(true);
    expect((await put(withToken(t4.qrToken))).status).toBe(200);
    const anonPut = await put(shares);
    expect(anonPut.status).toBe(401);
    expect(await anonPut.json()).toEqual({ error: "UNAUTHENTICATED" });
    expect((await put(withToken(t1.qrToken))).status).toBe(404);
    expect((await routeFetch(`/api/orders/A-999/shares?table=${t4.qrToken}`)).status).toBe(404);

    browser.cookie = staffCookie("emp-aina"); // PartTime
    expect((await routeFetch(shares)).status).toBe(200);
  });

  it("answer 500 INTERNAL without leaking details when the store fails unexpectedly", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    server.store = { listTables: async () => Promise.reject(new Error("disk on fire")) } as unknown as DataStore;
    const res = await routeFetch("/api/tables");
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "INTERNAL" });
    spy.mockRestore();
  });
});

describe("HttpStore", () => {
  it("HttpStore surfaces FORBIDDEN and UNAUTHENTICATED as StoreErrors", async () => {
    useFreshServerStore();
    const store = new HttpStore();
    const [category] = await store.listCategories();
    browser.cookie = staffCookie("emp-aina");
    await expect(
      store.createItem({
        categoryId: category.id,
        nameEn: "Nasi Kerabu",
        nameBm: "Nasi Kerabu",
        descEn: "",
        descBm: "",
        priceSen: 1290,
        imageUrl: null,
        halal: true,
        spiceLevel: 1,
        allergens: [],
        prepTargetMin: 10,
        available: true,
      }),
    ).rejects.toMatchObject({ name: "StoreError", code: "FORBIDDEN" });
    browser.cookie = null;
    await expect(store.pageOrders({}, { offset: 0, limit: 20 })).rejects.toMatchObject({
      name: "StoreError",
      code: "UNAUTHENTICATED",
    });
  });

  it("rebuilds StoreError from an error body and throws plain errors otherwise", async () => {
    const respond = (status: number, body: string) =>
      vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
    const store = new HttpStore("https://pos.example");

    respond(400, JSON.stringify({ error: "PROMO_INVALID" }));
    await expect(store.createOrder("s1", "NOPE")).rejects.toMatchObject({ name: "StoreError", code: "PROMO_INVALID" });

    respond(500, "<html>oops</html>");
    const err = await store.listTables().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toHaveProperty("code");

    respond(418, JSON.stringify({ error: "TEAPOT" }));
    await expect(store.listTables()).rejects.not.toHaveProperty("code");
  });

  it("HttpStore sends the table token from the diner's path", async () => {
    const fetchMock = vi.fn(async () => Response.json([]));
    vi.stubGlobal("fetch", fetchMock);
    const atTable = new HttpStore("", { tableToken: () => "f5s4kqbbuv" });
    await atTable.listBillShares("A-001");
    await atTable.setBillShares("A-001", "equal");
    const offTable = new HttpStore("", { tableToken: () => null });
    await offTable.listBillShares("A-001");
    await offTable.setBillShares("A-001", "equal");
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls).toEqual([
      "/api/orders/A-001/shares?table=f5s4kqbbuv",
      "/api/orders/A-001/shares?table=f5s4kqbbuv",
      "/api/orders/A-001/shares",
      "/api/orders/A-001/shares",
    ]);
  });

  it("prefixes the base URL and encodes path and query values", async () => {
    const fetchMock = vi.fn(async () => Response.json(null));
    vi.stubGlobal("fetch", fetchMock);
    const store = new HttpStore("https://pos.example");
    await store.getTableByToken("a b/c");
    await store.listOrders({ statuses: ["New", "Cooking"], since: "2026-12-09T00:00:00.000Z" });
    await store.listOrders({ statuses: ["Served"], until: "2026-12-10T00:00:00.000Z" });
    await store.getOrder("A/1");
    await store.listOrders({ sessionId: "s 1" });
    await store.listBillShares("A/1");
    await store.payBillShare("share/1");
    expect(await store.listOrders({ statuses: [] })).toEqual([]);
    expect(await store.listOrders({ since: "yesterday" })).toEqual([]);
    expect(await store.listOrders({ until: "tomorrow" })).toEqual([]);
    expect(await store.findPromo("  ")).toBeNull();
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls).toEqual([
      "https://pos.example/api/tables?token=a+b%2Fc",
      "https://pos.example/api/orders?status=New&status=Cooking&since=2026-12-09T00%3A00%3A00.000Z",
      "https://pos.example/api/orders?status=Served&until=2026-12-10T00%3A00%3A00.000Z",
      "https://pos.example/api/orders/A%2F1",
      "https://pos.example/api/orders?session=s+1",
      "https://pos.example/api/orders/A%2F1/shares",
      "https://pos.example/api/bill-shares/share%2F1/pay",
    ]);
  });
});
