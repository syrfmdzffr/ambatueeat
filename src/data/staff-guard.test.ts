// @vitest-environment node
// Role checks on the staff routes, with the route modules called directly against a temp SQLite
// PrismaStore. The cookie only names the employee; the role always comes from the database.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDatabases } from "@/test/sqlite-db";
import { TEST_SESSION_SECRET, staffCookie } from "@/test/staff-cookie";
import type { ServerStore } from "./server-store";

const server = vi.hoisted(() => ({ store: null as ServerStore | null }));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("./server-store", () => ({
  getServerStore: async () => {
    if (!server.store) throw new Error("no test store");
    return server.store;
  },
}));

import * as menuRoute from "@/app/api/menu/route";
import * as itemAvailabilityRoute from "@/app/api/items/[id]/availability/route";
import * as tablesRoute from "@/app/api/tables/route";
import * as sessionsRoute from "@/app/api/sessions/route";
import * as ordersRoute from "@/app/api/orders/route";
import * as orderRoute from "@/app/api/orders/[id]/route";
import * as statusRoute from "@/app/api/orders/[id]/status/route";
import { PrismaStore } from "./prisma-store";

const dbs = createTestDatabases("ambatueeat-guard-");
let store: PrismaStore;

beforeAll(() => dbs.setup(), 60_000);
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
  vi.stubEnv("DATABASE_URL", "file:./unused-by-tests.db");
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  store = new PrismaStore(dbs.freshClient(), { bus: { publish() {}, subscribe: () => () => {} } });
  server.store = store;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  server.store = null;
  await dbs.disconnectAll();
});
afterAll(() => dbs.cleanup());

const AINA = staffCookie("emp-aina"); // PartTime
const ZAHID = staffCookie("emp-zahid"); // FullTime
const ASYRAF = staffCookie("emp-asyraf"); // Owner

const params = (id = "") => ({ params: Promise.resolve({ id }) });

function req(path: string, init: { method?: string; cookie?: string; body?: unknown; contentType?: string } = {}) {
  const headers: Record<string, string> = {};
  if (init.cookie) headers.cookie = init.cookie;
  if (init.body !== undefined) headers["Content-Type"] = init.contentType ?? "application/json";
  return new Request(`http://localhost${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}

const listOrders = (query: string, cookie?: string) => ordersRoute.GET(req(`/api/orders?${query}`, { cookie }));
const setAvailable = (itemId: string, cookie?: string) =>
  itemAvailabilityRoute.PUT(req(`/api/items/${itemId}/availability`, { method: "PUT", cookie, body: { available: false } }), params(itemId));
const setStatus = (orderId: string, status: string, cookie?: string, contentType?: string) =>
  statusRoute.POST(req(`/api/orders/${orderId}/status`, { method: "POST", cookie, body: { status }, contentType }), params(orderId));

async function newOrder() {
  return (await store.listOrders({ statuses: ["New"] }))[0];
}

describe("staff route guards", () => {
  it("PartTime is refused by FullTime and Owner routes and keeps kitchen routes", async () => {
    const [item] = await store.listItems();
    const refused = await setAvailable(item.id, AINA);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ error: "FORBIDDEN" });
    expect((await store.listItems())[0].available).toBe(item.available);

    expect((await listOrders("status=New&status=Cooking&status=Ready", AINA)).status).toBe(200);
    const order = await newOrder();
    const cooking = await setStatus(order.id, "Cooking", AINA);
    expect(cooking.status).toBe(200);
    expect((await cooking.json()).status).toBe("Cooking");
    expect((await orderRoute.GET(req(`/api/orders/${order.id}`, { cookie: AINA }), params(order.id))).status).toBe(200);
    expect((await tablesRoute.GET(req("/api/tables", { cookie: AINA }))).status).toBe(200);

    // FullTime may toggle availability.
    expect((await setAvailable(item.id, ZAHID)).status).toBe(200);
    expect((await store.listItems())[0].available).toBe(false);
  });

  it("listing Served orders needs history", async () => {
    const since = new Date(Date.now() - 86_400_000).toISOString();
    for (const query of ["status=Served", "", `status=New&since=${since}`, `status=New&until=${since}`]) {
      const res = await listOrders(query, AINA);
      expect(res.status, query).toBe(403);
      expect(await res.json()).toEqual({ error: "FORBIDDEN" });
      expect((await listOrders(query, ZAHID)).status, query).toBe(200);
    }
    // until is honoured and parsed like since.
    const all = (await (await listOrders("status=Served", ZAHID)).json()) as { id: string; createdAt: string }[];
    const newest = all[0];
    const before = (await (await listOrders(`status=Served&until=${newest.createdAt}`, ZAHID)).json()) as {
      id: string;
    }[];
    expect(before.map((o) => o.id)).not.toContain(newest.id);
    expect((await listOrders("status=Served&until=yesterday", ZAHID)).status).toBe(400);
  });

  it("no cookie means 401 on staff routes and 200 on diner routes", async () => {
    const [item] = await store.listItems();
    const order = await newOrder();
    const unauthenticated = [
      await setStatus(order.id, "Cooking"),
      await orderRoute.GET(req(`/api/orders/${order.id}`), params(order.id)),
      await setAvailable(item.id),
      await tablesRoute.GET(req("/api/tables")),
      await listOrders("status=New"),
      await listOrders("status=Served"),
    ];
    for (const res of unauthenticated) {
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "UNAUTHENTICATED" });
    }
    expect((await store.getOrder(order.id))?.status).toBe("New");

    expect((await menuRoute.GET()).status).toBe(200);
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    expect((await tablesRoute.GET(req(`/api/tables?token=${table.qrToken}`))).status).toBe(200);
    const session = await (await sessionsRoute.POST(req("/api/sessions", { method: "POST", body: { tableId: table.id } }))).json();
    const mine = await listOrders(`session=${session.id}`);
    expect(mine.status).toBe(200);
    expect(await mine.json()).toEqual([]);
  });

  it("staff writes must be JSON", async () => {
    const order = await newOrder();
    const res = await setStatus(order.id, "Cooking", ASYRAF, "text/plain");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "BAD_REQUEST" });
    expect((await store.getOrder(order.id))?.status).toBe("New");
    const bodyless = await statusRoute.POST(
      new Request(`http://localhost/api/orders/${order.id}/status`, {
        method: "POST",
        headers: { cookie: ASYRAF },
        body: JSON.stringify({ status: "Cooking" }),
      }),
      params(order.id),
    );
    // A body with no Content-Type is refused too.
    expect(bodyless.status).toBe(400);
    expect((await setStatus(order.id, "Cooking", ASYRAF, "application/json; charset=utf-8")).status).toBe(200);
  });

  it("the role is read from the database, not the cookie", async () => {
    const [item] = await store.listItems();
    await store.updateEmployee("emp-zahid", { name: "Zahid", role: "Owner", type: "FullTime", hourlyRateSen: null });
    const cookie = staffCookie("emp-zahid");
    expect((await setAvailable(item.id, cookie)).status).toBe(200);
    await store.updateEmployee("emp-zahid", { name: "Zahid", role: "PartTime", type: "PartTime", hourlyRateSen: 1200 });
    expect((await setAvailable(item.id, cookie)).status).toBe(403);
  });
});
