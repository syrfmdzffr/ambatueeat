// @vitest-environment node
// The admin API routes: role checks on every route, staff password resets and order history
// paging, with the route handlers called in-process against a temp SQLite PrismaStore.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loginLimiter } from "@/auth/rate-limit";
import { dispatchApi } from "@/test/api-router";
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

import { PrismaStore } from "./prisma-store";

const dbs = createTestDatabases("ambatueeat-admin-");
let store: PrismaStore;

beforeAll(() => dbs.setup(), 60_000);
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
  vi.stubEnv("DATABASE_URL", "file:./unused-by-tests.db");
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  loginLimiter.reset();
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

function call(method: string, path: string, opts: { cookie?: string; body?: unknown } = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  return dispatchApi(
    new Request(`http://localhost${path}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
  );
}

const ITEM = {
  categoryId: "cat-nasi",
  nameEn: "Nasi Kerabu Special",
  nameBm: "Nasi Kerabu Istimewa",
  descEn: "",
  descBm: "",
  priceSen: 1290,
  imageUrl: null,
  halal: true,
  spiceLevel: 1,
  allergens: ["fish"],
  prepTargetMin: 12,
  available: true,
};
const CATEGORY = { nameEn: "Desserts", nameBm: "Pencuci mulut", sortOrder: 5 };
const PROMO = {
  code: "EID15",
  percent: 15,
  validFrom: "2020-01-01T00:00:00.000Z",
  validTo: "2099-12-31T00:00:00.000Z",
  active: true,
};
const EMPLOYEE = { name: "Siti", role: "PartTime", type: "PartTime", hourlyRateSen: 1200 };

/** Every admin route with a valid request, so only the cookie decides the answer. */
const ADMIN_ROUTES: [method: string, path: string, body?: unknown][] = [
  ["POST", "/api/categories", CATEGORY],
  ["PUT", "/api/categories/cat-nasi", { ...CATEGORY, nameEn: "Rice dishes" }],
  ["DELETE", "/api/categories/cat-nasi"],
  ["POST", "/api/items", ITEM],
  ["PUT", "/api/items/item-nasi-kerabu", { ...ITEM, priceSen: 1590 }],
  ["DELETE", "/api/items/item-nasi-kerabu"],
  ["POST", "/api/tables", { name: "Patio 1" }],
  ["PUT", "/api/tables/table-1", { name: "Window 1" }],
  ["DELETE", "/api/tables/table-1"],
  ["POST", "/api/tables/table-1/token"],
  ["GET", "/api/promotions"],
  ["POST", "/api/promotions", PROMO],
  ["PUT", "/api/promotions/promo-raya10", { ...PROMO, code: "RAYA10", active: false }],
  ["DELETE", "/api/promotions/promo-raya10"],
  ["GET", "/api/staff"],
  ["POST", "/api/staff", EMPLOYEE],
  ["PUT", "/api/staff/emp-nabil", { name: "Nabil", role: "PartTime", type: "PartTime", hourlyRateSen: 1000 }],
  ["DELETE", "/api/staff/emp-nabil"],
  ["PUT", "/api/staff/emp-nabil/password", { password: "a-new-pass-123" }],
  ["GET", "/api/order-history?status=Served&limit=5"],
];

async function snapshot() {
  const [items, categories, tables, promotions, employees, page] = await Promise.all([
    store.listItems(),
    store.listCategories(),
    store.listTables(),
    store.listPromotions(),
    store.listEmployees(),
    store.pageOrders({}, { offset: 0, limit: 1 }),
  ]);
  const nabil = await store.getStaffCredentials("emp-nabil");
  return { items, categories, tables, promotions, employees, total: page.total, nabil };
}

describe("admin routes", () => {
  it("every admin route refuses a missing cookie and a PartTime cookie", async () => {
    const before = await snapshot();
    for (const [method, path, body] of ADMIN_ROUTES) {
      const anonymous = await call(method, path, { body });
      expect(anonymous.status, `${method} ${path} without a cookie`).toBe(401);
      expect(await anonymous.json()).toEqual({ error: "UNAUTHENTICATED" });
      const partTime = await call(method, path, { body, cookie: AINA });
      expect(partTime.status, `${method} ${path} as PartTime`).toBe(403);
      expect(await partTime.json()).toEqual({ error: "FORBIDDEN" });
    }
    expect(await snapshot()).toEqual(before);
  });

  it("FullTime manages the menu but not staff", async () => {
    const created = await call("POST", "/api/items", { cookie: ZAHID, body: ITEM });
    expect(created.status).toBe(200);
    const item = await created.json();
    expect(item).toMatchObject({ nameEn: ITEM.nameEn, archived: false });
    expect((await store.listItems()).map((i) => i.id)).toContain(item.id);

    const refused = await call("POST", "/api/staff", { cookie: ZAHID, body: EMPLOYEE });
    expect(refused.status).toBe(403);
    expect((await store.listEmployees()).map((e) => e.name)).not.toContain("Siti");
  });

  it("the Owner's writes answer the store's results", async () => {
    const del = await call("DELETE", "/api/items/item-nasi-kerabu", { cookie: ASYRAF });
    expect(del.status).toBe(200);
    expect(await del.json()).toEqual({ archived: true });
    const inUse = await call("DELETE", "/api/categories/cat-nasi", { cookie: ASYRAF });
    expect(inUse.status).toBe(409);
    expect(await inUse.json()).toEqual({ error: "IN_USE" });
    const bad = await call("POST", "/api/items", { cookie: ASYRAF, body: { ...ITEM, priceSen: "12.90" } });
    expect(bad.status).toBe(400);
    const table = await call("POST", "/api/tables", { cookie: ASYRAF, body: { name: "Patio 1" } });
    expect(table.status).toBe(200);
    const { id } = await table.json();
    const token = await call("POST", `/api/tables/${id}/token`, { cookie: ASYRAF });
    expect(token.status).toBe(200);
    expect((await token.json()).qrToken).toMatch(/^[a-z0-9]{10}$/);
  });

  it("writes without a body pass the JSON check, even with an empty body stream as Next.js gives", async () => {
    // Next.js route handlers see a (empty) body stream for a DELETE or POST sent without a body.
    const bodyless = (method: string, path: string) =>
      dispatchApi(
        new Request(`http://localhost${path}`, {
          method,
          headers: { cookie: ASYRAF },
          body: new ReadableStream({ start: (c) => c.close() }),
          duplex: "half",
        } as RequestInit),
      );
    const del = await bodyless("DELETE", "/api/items/item-nasi-kerabu");
    expect(del.status).toBe(200);
    expect(await del.json()).toEqual({ archived: true });
    const token = await bodyless("POST", "/api/tables/table-12/token");
    expect(token.status).toBe(200);

    // A body without a Content-Type (a cross-site no-cors fetch can send one) is still refused.
    const sneaky = await dispatchApi(
      new Request("http://localhost/api/staff", {
        method: "POST",
        headers: { cookie: ASYRAF },
        body: new Blob([JSON.stringify(EMPLOYEE)]),
      }),
    );
    expect(sneaky.status).toBe(400);
    expect((await store.listEmployees()).map((e) => e.name)).not.toContain("Siti");
  });

  it("password reset: Owner only, rule-checked, and it signs the employee out", async () => {
    const reset = (password: unknown) =>
      call("PUT", "/api/staff/emp-aina/password", { cookie: ASYRAF, body: { password } });
    const short = await reset("short");
    expect(short.status).toBe(400);
    expect(await short.json()).toEqual({ error: "BAD_REQUEST" });
    expect((await reset(42)).status).toBe(400);
    expect((await call("GET", "/api/auth/me", { cookie: AINA })).status).toBe(200);

    const ok = await reset("a-new-pass-123");
    expect(ok.status).toBe(200);
    expect(ok.headers.get("set-cookie")).toBeNull();
    expect((await call("GET", "/api/auth/me", { cookie: AINA })).status).toBe(401);

    const login = await call("POST", "/api/auth/login", { body: { employeeId: "emp-aina", password: "a-new-pass-123" } });
    expect(login.status).toBe(200);
    expect((await login.json()).staff).toEqual({ id: "emp-aina", name: "Aina", role: "PartTime" });

    const unknown = await call("PUT", "/api/staff/emp-nobody/password", { cookie: ASYRAF, body: { password: "a-new-pass-123" } });
    expect(unknown.status).toBe(404);
  });

  it("setting your own password keeps you signed in with a fresh cookie", async () => {
    const res = await call("PUT", "/api/staff/emp-asyraf/password", { cookie: ASYRAF, body: { password: "owner-pass-123" } });
    expect(res.status).toBe(200);
    expect((await call("GET", "/api/auth/me", { cookie: ASYRAF })).status).toBe(401);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^ae_staff=[^;]+;.*HttpOnly/i);
    const fresh = setCookie.split(";")[0];
    const me = await call("GET", "/api/auth/me", { cookie: fresh });
    expect(me.status).toBe(200);
    expect((await me.json()).staff.id).toBe("emp-asyraf");
  });

  it("an Owner cannot delete their own account", async () => {
    // As the only Owner, the last-Owner rule answers first.
    const last = await call("DELETE", "/api/staff/emp-asyraf", { cookie: ASYRAF });
    expect(last.status).toBe(409);
    expect(await last.json()).toEqual({ error: "LAST_OWNER" });
    await store.updateEmployee("emp-zahid", { name: "Zahid", role: "Owner", type: "FullTime", hourlyRateSen: null });

    const res = await call("DELETE", "/api/staff/emp-asyraf", { cookie: ASYRAF });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "BAD_REQUEST" });
    expect((await store.listEmployees()).map((e) => e.id)).toContain("emp-asyraf");
  });

  it("order-history pages and filters", async () => {
    const res = await call("GET", "/api/order-history?status=Served&limit=5", { cookie: ZAHID });
    expect(res.status).toBe(200);
    const page = await res.json();
    expect(page.orders).toHaveLength(5);
    expect(page.total).toBeGreaterThan(5);
    for (const o of page.orders) expect(o.status).toBe("Served");

    const next = await (await call("GET", "/api/order-history?status=Served&limit=5&offset=5", { cookie: ZAHID })).json();
    expect(next.orders.map((o: { id: string }) => o.id)).not.toContain(page.orders[0].id);
    expect(next.total).toBe(page.total);

    const until = page.orders[0].createdAt;
    const older = await (
      await call("GET", `/api/order-history?status=Served&until=${encodeURIComponent(until)}`, { cookie: ZAHID })
    ).json();
    expect(older.total).toBeLessThan(page.total);

    for (const q of ["limit=500", "limit=0", "offset=-1", "offset=abc", "status=Bogus", "since=yesterday"]) {
      const bad = await call("GET", `/api/order-history?${q}`, { cookie: ZAHID });
      expect(bad.status, q).toBe(400);
    }
  });
});
