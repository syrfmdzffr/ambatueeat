// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ServerStore } from "@/data/server-store";
import type { Order } from "@/domain/types";
import { createTestDatabases } from "@/test/sqlite-db";
import { TEST_SESSION_SECRET, staffCookie } from "@/test/staff-cookie";

const server = vi.hoisted(() => ({ store: null as ServerStore | null }));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/data/server-store", () => ({
  getServerStore: async () => {
    if (!server.store) throw new Error("no test store");
    return server.store;
  },
}));

import { GET } from "@/app/api/events/route";
import { PrismaStore } from "@/data/prisma-store";
import { serverBus } from "./server-bus";

const dbs = createTestDatabases("ambatueeat-events-");
let store: PrismaStore;
let client: ReturnType<typeof dbs.freshClient>;

beforeAll(() => dbs.setup(), 60_000);
beforeEach(() => {
  // /api/events exists only in real mode.
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
  vi.stubEnv("DATABASE_URL", "file:./unused-by-tests.db");
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  client = dbs.freshClient();
  store = new PrismaStore(client, { bus: { publish() {}, subscribe: () => () => {} } });
  server.store = store;
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  server.store = null;
  await dbs.disconnectAll();
});
afterAll(() => dbs.cleanup());

/** A signed-in PartTime staff member's cookie (every role holds `orders`). */
const STAFF = { cookie: staffCookie("emp-aina") };

function events(query = "", init: RequestInit = {}): Request {
  return new Request(`http://localhost/api/events${query}`, init);
}

async function tokenOf(tableId: string): Promise<string> {
  return (await store.listTables()).find((t) => t.id === tableId)!.qrToken;
}

/** Reads the stream until `until` appears, and returns its `data:` lines. */
async function readDataUntil(res: Response, until: string): Promise<string[]> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes(until)) {
    const { value, done } = await reader.read();
    if (done) break;
    text += decoder.decode(value);
  }
  reader.releaseLock();
  return text.split("\n").filter((l) => l.startsWith("data: "));
}

const orderOn = (tableId: string, id: string) => ({ id, tableId }) as unknown as Order;

describe("serverBus", () => {
  it("is cached on globalThis so module reloads share one bus", async () => {
    vi.resetModules();
    const again = (await import("./server-bus")).serverBus;
    expect(again).toBe(serverBus);
  });

  it("delivers to subscribers once and stops after unsubscribe", () => {
    const fn = vi.fn();
    const off = serverBus.subscribe(fn);
    serverBus.publish({ type: "demo.reset" });
    off();
    off();
    serverBus.publish({ type: "demo.reset" });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("a throwing subscriber does not break publish or other subscribers", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const good = vi.fn();
    const offBad = serverBus.subscribe(() => {
      throw new Error("boom");
    });
    const offGood = serverBus.subscribe(good);
    expect(() => serverBus.publish({ type: "demo.reset" })).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
    offBad();
    offGood();
    spy.mockRestore();
  });
});

describe("GET /api/events", () => {
  it("answers 404 NOT_FOUND in demo mode without subscribing", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    const before = serverBus.subscriberCount();
    const res = await GET(new Request("http://localhost/api/events"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "NOT_FOUND" });
    expect(serverBus.subscriberCount()).toBe(before);
  });

  it("streams bus events as SSE and unsubscribes on abort", async () => {
    const before = serverBus.subscriberCount();
    const ac = new AbortController();
    const res = await GET(events("", { signal: ac.signal, headers: STAFF }));
    expect(res.headers.get("Content-Type")).toMatch(/^text\/event-stream/);
    expect(res.headers.get("Cache-Control")).toMatch(/no-cache/);
    expect(serverBus.subscriberCount()).toBe(before + 1);

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    serverBus.publish({ type: "cart.changed", sessionId: "s1" });
    while (!text.includes("cart.changed")) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
    }
    expect(text).toContain(`data: ${JSON.stringify({ type: "cart.changed", sessionId: "s1" })}\n\n`);

    ac.abort();
    expect(serverBus.subscriberCount()).toBe(before);
    const end = await reader.read();
    expect(end.done).toBe(true);
  });

  it("sends a ping comment every 25 seconds", async () => {
    // Only the interval is faked: the staff check reads the database, which needs real timers.
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const ac = new AbortController();
    const res = await GET(events("", { signal: ac.signal, headers: STAFF }));
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    await reader.read(); // initial preamble
    vi.advanceTimersByTime(25_000);
    const { value } = await reader.read();
    expect(decoder.decode(value)).toBe(": ping\n\n");
    ac.abort();
  });

  it("unsubscribes when the client cancels the stream", async () => {
    const before = serverBus.subscriberCount();
    const res = await GET(events("", { headers: STAFF }));
    expect(serverBus.subscriberCount()).toBe(before + 1);
    await res.body!.cancel();
    expect(serverBus.subscriberCount()).toBe(before);
  });

  it("answers 401 UNAUTHENTICATED with no staff cookie and no table token, without subscribing", async () => {
    const before = serverBus.subscriberCount();
    const res = await GET(events());
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHENTICATED" });
    expect(serverBus.subscriberCount()).toBe(before);
  });

  it("answers 404 NOT_FOUND for an unknown or archived table token", async () => {
    const before = serverBus.subscriberCount();
    const unknown = await GET(events("?table=nope"));
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toEqual({ error: "NOT_FOUND" });
    const token = await tokenOf("table-1");
    await client.diningTable.update({ where: { id: "table-1" }, data: { archived: true } });
    const archived = await GET(events(`?table=${encodeURIComponent(token)}`));
    expect(archived.status).toBe(404);
    expect(serverBus.subscriberCount()).toBe(before);
  });

  it("a table stream receives only that table's events, in order", async () => {
    const session = await store.openSession("table-4");
    const ac = new AbortController();
    const res = await GET(events(`?table=${encodeURIComponent(await tokenOf("table-4"))}`, { signal: ac.signal }));
    expect(res.status).toBe(200);
    const sent = [
      { type: "order.changed", order: orderOn("table-1", "A-101") },
      { type: "cart.changed", sessionId: session.id },
      { type: "order.changed", order: orderOn("table-4", "A-104") },
      { type: "catalog.changed", kind: "menu" },
    ] as const;
    for (const e of sent) serverBus.publish(e);
    const lines = await readDataUntil(res, "catalog.changed");
    expect(lines).toEqual(sent.slice(1).map((e) => `data: ${JSON.stringify(e)}`));
    ac.abort();
  });

  it("a signed-in staff stream receives every event", async () => {
    const ac = new AbortController();
    const res = await GET(events("", { signal: ac.signal, headers: STAFF }));
    expect(res.status).toBe(200);
    const sent = [
      { type: "order.changed", order: orderOn("table-1", "A-101") },
      { type: "cart.changed", sessionId: "sess-anywhere" },
      { type: "bill.changed", orderId: "A-101", sessionId: "sess-anywhere" },
      { type: "catalog.changed", kind: "staff" },
    ] as const;
    for (const e of sent) serverBus.publish(e);
    const lines = await readDataUntil(res, '"kind":"staff"');
    expect(lines).toEqual(sent.map((e) => `data: ${JSON.stringify(e)}`));
    ac.abort();
  });
});
