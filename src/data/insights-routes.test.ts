// @vitest-environment node
// The insights API routes: who may read which aggregate, bad ranges, and what the public pairs
// route may carry, with the route handlers called in-process against a temp SQLite PrismaStore.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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

const dbs = createTestDatabases("ambatueeat-insights-");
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

function get(path: string, cookie?: string): Promise<Response> {
  return dispatchApi(new Request(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));
}

describe("insights routes", () => {
  it("insights routes check dashboard, reports and kitchen per range", async () => {
    expect((await get("/api/insights?range=7d")).status).toBe(401);
    expect((await get("/api/insights?range=7d", AINA)).status).toBe(403);
    const ok = await get("/api/insights?range=7d", ZAHID);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toBe("no-store");
    const body = await ok.json();
    expect(body.range).toEqual({ preset: "7d" });
    expect(body.kpis.orders).toBeGreaterThan(0);

    const custom = "/api/insights?from=2026-12-01&to=2026-12-07";
    expect((await get(custom, ZAHID)).status).toBe(403);
    const report = await get(custom, ASYRAF);
    expect(report.status).toBe(200);
    expect((await report.json()).range).toEqual({ from: "2026-12-01", to: "2026-12-07" });

    expect((await get("/api/kitchen-stats")).status).toBe(401);
    const stats = await get("/api/kitchen-stats", AINA);
    expect(stats.status).toBe(200);
    expect(Object.keys(await stats.json()).sort()).toEqual(["avgPrepSecToday", "readyToday"]);
  });

  it("a bad range is BAD_REQUEST", async () => {
    for (const q of [
      "range=week",
      "",
      "from=2026-12-01",
      "to=2026-12-07",
      "range=7d&from=2026-12-01&to=2026-12-07",
      "from=2025-01-01&to=2026-02-04",
      "from=2026-12-09&to=2026-12-01",
      "from=2026-13-01&to=2026-13-02",
    ]) {
      // Refused before the session is looked at, whoever asks.
      for (const cookie of [undefined, AINA, ASYRAF]) {
        const res = await get(`/api/insights?${q}`, cookie);
        expect(res.status, q).toBe(400);
        expect(await res.json()).toEqual({ error: "BAD_REQUEST" });
      }
    }
  });

  it("public pairs carry only item ids and confidence and need 5 orders together", async () => {
    const res = await get("/api/pairs");
    expect(res.status).toBe(200);
    const cache = res.headers.get("Cache-Control") ?? "";
    expect(cache).toContain("public");
    expect(cache).toContain("s-maxage=600");
    expect(cache).toContain("stale-while-revalidate=3600");
    const body = await res.json();
    expect(Object.keys(body)).toEqual(["pairs"]);
    expect(body.pairs.length).toBeGreaterThan(0);
    for (const p of body.pairs) {
      expect(Object.keys(p).sort()).toEqual(["confidence", "itemId", "withItemId"]);
      expect(p.confidence).toBeGreaterThanOrEqual(0.2);
      expect(p.confidence).toBeLessThanOrEqual(1);
    }
    const text = JSON.stringify(body);
    expect(text).not.toContain('"A-');
    expect(text).not.toContain("table-");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(text).toContain("item-teh-tarik");

    expect(await store.deleteItem("item-teh-tarik")).toEqual({ archived: true });
    const after = await (await get("/api/pairs")).json();
    expect(JSON.stringify(after)).not.toContain("item-teh-tarik");
  });

  it("errors from the public pairs route are not cached", async () => {
    server.store = null;
    const res = await get("/api/pairs");
    expect(res.status).toBe(500);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("demo mode answers 404", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    for (const path of ["/api/insights?range=7d", "/api/insights?range=week", "/api/kitchen-stats", "/api/pairs"]) {
      const res = await get(path, ASYRAF);
      expect(res.status, path).toBe(404);
    }
  });
});
