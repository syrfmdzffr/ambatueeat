// @vitest-environment node
// Runs the shared DataStore contract against PrismaStore on real SQLite files.
// The schema is pushed and seeded once into a template file; each case gets its own copy.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestDatabases } from "@/test/sqlite-db";
import { INSIGHTS_MEMO_MAX, PrismaStore, seedDatabase } from "./prisma-store";
import { runStoreContract } from "./store.contract";
import type { AppEvent } from "@/realtime/events";
import { serverBus } from "@/realtime/server-bus";

const dbs = createTestDatabases("ambatueeat-prisma-");
const freshClient = () => dbs.freshClient();

beforeAll(() => dbs.setup(), 60_000);
afterEach(() => dbs.disconnectAll());
afterAll(() => dbs.cleanup());

const clientOf = new WeakMap<object, ReturnType<typeof freshClient>>();
runStoreContract(
  "PrismaStore",
  async () => {
    const client = freshClient();
    const store = new PrismaStore(client);
    clientOf.set(store, client);
    return store;
  },
  {
    async setItemPrice(store, itemId, priceSen) {
      await clientOf.get(store)!.item.update({ where: { id: itemId }, data: { priceSen } });
    },
    // The store runs on the real clock, as the database was seeded on it.
    now: () => new Date(),
  },
);

describe("PrismaStore", () => {
  it("getInsights is memoised and cleared by an order write", async () => {
    const prisma = freshClient();
    const store = new PrismaStore(prisma, { bus: { publish() {}, subscribe: () => () => {} } });
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const p = await store.joinSession(session.id, "Aina");
    const [item] = await store.listItems();
    await store.setCartLine(session.id, p.id, item.id, 1);
    const pending = await store.createOrder(session.id);

    const spy = vi.spyOn(prisma.order, "findMany");
    const first = await store.getInsights({ preset: "7d" });
    expect(await store.getInsights({ preset: "7d" })).toEqual(first);
    expect(spy).toHaveBeenCalledTimes(1);

    await store.markOrderPaid(pending.id);
    const writes = spy.mock.calls.length;
    const after = await store.getInsights({ preset: "7d" });
    expect(spy).toHaveBeenCalledTimes(writes + 1);
    expect(after.kpis.orders).toBe(first.kpis.orders + 1);
  });

  it("the insights memo holds at most INSIGHTS_MEMO_MAX ranges", async () => {
    const prisma = freshClient();
    const store = new PrismaStore(prisma, { bus: { publish() {}, subscribe: () => () => {} } });
    for (let d = 1; d <= INSIGHTS_MEMO_MAX + 5; d++) {
      await store.getInsights({ from: `2026-01-${String(d).padStart(2, "0")}`, to: "2026-02-01" });
    }
    const memo = (store as unknown as { insightsMemo: Map<string, unknown> }).insightsMemo;
    expect(memo.size).toBe(INSIGHTS_MEMO_MAX);
    // The newest range is kept; the oldest went first.
    expect(memo.has("c:2026-01-21:2026-02-01")).toBe(true);
    expect(memo.has("c:2026-01-01:2026-02-01")).toBe(false);
  });

  it("seedDatabase replaces existing data and keeps the order sequence", async () => {
    // The seed's order count depends on `now` (orders served after it, or older than 30 days, are
    // left out), so both seeds use one fixed instant. The template's wall-clock seed would not do:
    // an order can cross `now` between the two seeds.
    const now = new Date("2026-12-09T11:00:00.000Z");
    const prisma = freshClient();
    await seedDatabase(prisma, now);
    const store = new PrismaStore(prisma, { now: () => now });
    const seeded = await store.listOrders();
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const p = await store.joinSession(session.id, "Aina");
    const [item] = await store.listItems();
    await store.setCartLine(session.id, p.id, item.id, 1);
    const first = await store.createOrder(session.id);

    await seedDatabase(prisma, now);
    expect((await store.listOrders()).map((o) => o.id)).toEqual(seeded.map((o) => o.id));
    await expect(store.getSession(session.id)).rejects.toMatchObject({ code: "NOT_FOUND" });

    // The sequence restarts right after the seeded orders, so the next order gets the same id again.
    const again = await store.openSession(table.id);
    const q = await store.joinSession(again.id, "Aina");
    await store.setCartLine(again.id, q.id, item.id, 1);
    expect((await store.createOrder(again.id)).id).toBe(first.id);
  });

  it("sorts A-1000 after A-999 when created at the same moment", async () => {
    const now = new Date("2026-12-09T06:00:00.000Z");
    const prisma = freshClient();
    const store = new PrismaStore(prisma, { now: () => now });
    // Start from an empty order history just below the 3-to-4 digit boundary.
    await prisma.orderItem.deleteMany();
    await prisma.order.deleteMany();
    await prisma.orderSeq.update({ where: { id: 1 }, data: { next: 999 } });
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const table = (await store.listTables()).filter((t) => t.status === "Available")[i];
      const session = await store.openSession(table.id);
      const p = await store.joinSession(session.id, "Aina");
      const [item] = await store.listItems();
      await store.setCartLine(session.id, p.id, item.id, 1);
      ids.push((await store.createOrder(session.id)).id);
    }
    expect(ids).toEqual(["A-999", "A-1000"]);
    const listed = (await store.listOrders({ since: now.toISOString() })).map((o) => o.id);
    expect(listed).toEqual(["A-1000", "A-999"]);
  });

  it("keeps existing remarks when remarks is omitted and treats a blank promo as none", async () => {
    const store = new PrismaStore(freshClient());
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const p = await store.joinSession(session.id, "Aina");
    const [item] = await store.listItems();
    await store.setCartLine(session.id, p.id, item.id, 1, "No ice");
    await store.setCartLine(session.id, p.id, item.id, 2);
    expect((await store.getSession(session.id)).lines[0]).toMatchObject({ qty: 2, remarks: "No ice" });
    await expect(store.setCartLine(session.id, "no-such-part", item.id, 1)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(store.setCartLine(session.id, p.id, "no-such-item", 1)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const order = await store.createOrder(session.id, "   ");
    expect(order.promoId).toBeNull();
    expect(order.items[0].remarks).toBe("No ice");
  });

  it("cancelling the only order sets cancelledAt, frees the table and closes the session", async () => {
    const store = new PrismaStore(freshClient());
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const p = await store.joinSession(session.id, "Aina");
    const [item] = await store.listItems();
    await store.setCartLine(session.id, p.id, item.id, 1);
    const order = await store.createOrder(session.id);
    const cancelled = await store.updateOrderStatus(order.id, "Cancelled");
    expect(cancelled).toEqual({ ...order, status: "Cancelled", cancelledAt: cancelled.cancelledAt });
    expect(cancelled.cancelledAt).not.toBeNull();
    expect((await store.listTables()).find((t) => t.id === table.id)?.status).toBe("Available");
    expect((await store.getSession(session.id)).session.closedAt).toBe(cancelled.cancelledAt);
  });

  it("sessionTableId answers the session's table, null for unknown", async () => {
    const store = new PrismaStore(freshClient(), { bus: { publish() {}, subscribe: () => () => {} } });
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    expect(await store.sessionTableId(session.id)).toBe(table.id);
    expect(await store.sessionTableId("sess-nope")).toBeNull();
  });

  it("publishes to an injected bus only after committed writes", async () => {
    const events: AppEvent[] = [];
    const store = new PrismaStore(freshClient(), {
      bus: { publish: (e) => void events.push(e), subscribe: () => () => {} },
    });
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const p = await store.joinSession(session.id, "Aina");
    const [item] = await store.listItems();
    await store.setCartLine(session.id, p.id, item.id, 1);
    const order = await store.createOrder(session.id);
    const paid = await store.markOrderPaid(order.id);
    const before = events.length;
    await expect(store.updateOrderStatus(order.id, "Ready")).rejects.toMatchObject({ code: "BAD_TRANSITION" });
    await expect(store.createOrder(session.id)).rejects.toMatchObject({ code: "EMPTY_CART" });
    expect(events).toHaveLength(before);
    const cooking = await store.updateOrderStatus(order.id, "Cooking");
    expect(events).toEqual([
      { type: "cart.changed", sessionId: session.id },
      { type: "cart.changed", sessionId: session.id },
      { type: "order.changed", order },
      { type: "order.changed", order: paid },
      { type: "order.changed", order: cooking },
    ]);
  });

  it("publishes to serverBus by default", async () => {
    const store = new PrismaStore(freshClient());
    const seen: AppEvent[] = [];
    const off = serverBus.subscribe((e) => seen.push(e));
    try {
      const table = (await store.listTables()).find((t) => t.status === "Available")!;
      const session = await store.openSession(table.id);
      await store.joinSession(session.id, "Aina");
      expect(seen).toEqual([{ type: "cart.changed", sessionId: session.id }]);
    } finally {
      off();
    }
  });

  describe("StaffAuthStore", () => {
    it("seeded staff can be given a password hash", async () => {
      const prisma = freshClient();
      const store = new PrismaStore(prisma);
      await seedDatabase(prisma, new Date(), { staffPasswordHash: "h" });
      expect(await store.getStaffCredentials("emp-aina")).toEqual({
        employee: { id: "emp-aina", name: "Aina", role: "PartTime", type: "PartTime", hourlyRateSen: expect.any(Number) },
        passwordHash: "h",
        sessionEpoch: 0,
      });
      expect(await store.getStaffCredentials("emp-nobody")).toBeNull();
    });

    it("the seed leaves staff without a password by default", async () => {
      const store = new PrismaStore(freshClient());
      expect(await store.getStaffCredentials("emp-asyraf")).toMatchObject({ passwordHash: null, sessionEpoch: 0 });
    });

    it("setStaffPasswordHash bumps the epoch", async () => {
      const prisma = freshClient();
      const store = new PrismaStore(prisma);
      await seedDatabase(prisma, new Date(), { staffPasswordHash: "old" });
      await store.setStaffPasswordHash("emp-aina", "new");
      expect(await store.getStaffCredentials("emp-aina")).toMatchObject({ passwordHash: "new", sessionEpoch: 1 });
      await store.setStaffPasswordHash("emp-aina", "newer");
      expect(await store.getStaffCredentials("emp-aina")).toMatchObject({ passwordHash: "newer", sessionEpoch: 2 });
      // Other staff are untouched.
      expect(await store.getStaffCredentials("emp-zahid")).toMatchObject({ passwordHash: "old", sessionEpoch: 0 });
      await expect(store.setStaffPasswordHash("emp-nobody", "x")).rejects.toMatchObject({ code: "NOT_FOUND" });
    });

    it("employee writes never return or clear the password", async () => {
      const prisma = freshClient();
      const store = new PrismaStore(prisma);
      await seedDatabase(prisma, new Date(), { staffPasswordHash: "h" });
      const updated = await store.updateEmployee("emp-aina", {
        name: "Aina",
        role: "PartTime",
        type: "PartTime",
        hourlyRateSen: 1300,
      });
      expect(Object.keys(updated).sort()).toEqual(["hourlyRateSen", "id", "name", "role", "type"]);
      expect(await store.getStaffCredentials("emp-aina")).toMatchObject({ passwordHash: "h", sessionEpoch: 0 });
      const created = await store.createEmployee({ name: "Siti", role: "PartTime", type: "PartTime", hourlyRateSen: 1200 });
      // A new account starts at a random epoch (see createEmployee), never 0.
      const creds = await store.getStaffCredentials(created.id);
      expect(creds).toMatchObject({ passwordHash: null });
      expect(creds!.sessionEpoch).toBeGreaterThan(0);
    });
  });

  it("admin writes publish catalog.changed on the server bus", async () => {
    const store = new PrismaStore(freshClient());
    const seen: AppEvent[] = [];
    const off = serverBus.subscribe((e) => seen.push(e));
    try {
      const [item] = await store.listItems();
      await store.setItemAvailable(item.id, false);
      const category = await store.createCategory({ nameEn: "Desserts", nameBm: "Pencuci mulut", sortOrder: 9 });
      const table = await store.createTable({ name: "Patio 1" });
      const promo = await store.createPromotion({
        code: "EID15",
        percent: 15,
        validFrom: "2020-01-01T00:00:00.000Z",
        validTo: "2099-12-31T00:00:00.000Z",
        active: true,
      });
      await store.createEmployee({ name: "Siti", role: "PartTime", type: "PartTime", hourlyRateSen: 1200 });
      // A refused write publishes nothing.
      await expect(store.createTable({ name: "patio 1" })).rejects.toMatchObject({ code: "DUPLICATE" });
      await store.deleteCategory(category.id);
      await store.deleteTable(table.id);
      await store.deletePromotion(promo.id);
      expect(seen).toEqual([
        { type: "catalog.changed", kind: "menu" },
        { type: "catalog.changed", kind: "menu" },
        { type: "catalog.changed", kind: "tables" },
        { type: "catalog.changed", kind: "promotions" },
        { type: "catalog.changed", kind: "staff" },
        { type: "catalog.changed", kind: "menu" },
        { type: "catalog.changed", kind: "tables" },
        { type: "catalog.changed", kind: "promotions" },
      ]);
    } finally {
      off();
    }
  });

  it("createTable places new tables after the last one", async () => {
    const store = new PrismaStore(freshClient());
    const a = await store.createTable({ name: "Patio 1" });
    const b = await store.createTable({ name: "Patio 2" });
    expect((await store.listTables()).slice(-2)).toEqual([a, b]);
  });

  describe("PaymentRefStore", () => {
    /** An order for Aina and Nabil on an Available table, split equally. */
    async function splitOrder(store: PrismaStore) {
      const table = (await store.listTables()).find((t) => t.status === "Available")!;
      const session = await store.openSession(table.id);
      const aina = await store.joinSession(session.id, "Aina");
      const nabil = await store.joinSession(session.id, "Nabil");
      const [first, second] = await store.listItems();
      await store.setCartLine(session.id, aina.id, first.id, 1);
      await store.setCartLine(session.id, nabil.id, second.id, 1);
      const order = await store.createOrder(session.id);
      return { order, nabil, shares: await store.setBillShares(order.id, "equal") };
    }

    it("setShareBillCode then findShareByBillCode returns the share", async () => {
      const store = new PrismaStore(freshClient());
      const { shares } = await splitOrder(store);
      expect(await store.getBillShare(shares[0].id)).toEqual({ ...shares[0], billCode: null });
      expect(await store.getBillShare("no-such-share")).toBeNull();

      await store.setShareBillCode(shares[0].id, "bill-abc");
      expect(await store.getBillShare(shares[0].id)).toEqual({ ...shares[0], billCode: "bill-abc" });
      expect(await store.findShareByBillCode("bill-abc")).toEqual(shares[0]);
      expect(await store.findShareByBillCode("bill-other")).toBeNull();
      await expect(store.setShareBillCode("no-such-share", "bill-x")).rejects.toMatchObject({ code: "NOT_FOUND" });
      // The domain BillShare stays free of the server-only bill code.
      expect(await store.listBillShares(shares[0].orderId)).toEqual(shares);
    });

    it("a bill code belongs to one share", async () => {
      const store = new PrismaStore(freshClient());
      const { shares } = await splitOrder(store);
      await store.setShareBillCode(shares[0].id, "bill-abc");
      await expect(store.setShareBillCode(shares[1].id, "bill-abc")).rejects.toThrow();
      expect((await store.getBillShare(shares[1].id))?.billCode).toBeNull();
      expect(await store.findShareByBillCode("bill-abc")).toEqual(shares[0]);
    });

    it("a bill code locks the split (payment in progress)", async () => {
      const store = new PrismaStore(freshClient());
      const { order, shares } = await splitOrder(store);
      await store.setShareBillCode(shares[1].id, "bill-abc");
      await expect(store.setBillShares(order.id, "byItem")).rejects.toMatchObject({ code: "SPLIT_LOCKED" });
      expect(await store.listBillShares(order.id)).toEqual(shares);
      expect((await store.getBillShare(shares[1].id))?.billCode).toBe("bill-abc");
    });

    it("setShareBillCode keeps the first code and returns it", async () => {
      const store = new PrismaStore(freshClient());
      const { shares } = await splitOrder(store);
      expect(await store.setShareBillCode(shares[0].id, "bill-abc")).toBe("bill-abc");
      expect(await store.setShareBillCode(shares[0].id, "bill-def")).toBe("bill-abc");
      expect((await store.getBillShare(shares[0].id))?.billCode).toBe("bill-abc");
      expect(await store.findShareByBillCode("bill-def")).toBeNull();
    });

    it("payBillShare is race-safe", async () => {
      const events: AppEvent[] = [];
      const store = new PrismaStore(freshClient(), {
        bus: { publish: (e) => void events.push(e), subscribe: () => () => {} },
      });
      const { order, nabil } = await splitOrder(store);
      const [share] = await store.setBillShares(order.id, "onePays", nabil.id);
      events.length = 0;

      const results = await Promise.allSettled([store.payBillShare(share.id), store.payBillShare(share.id)]);
      const ok = results.filter((r) => r.status === "fulfilled");
      const failed = results.filter((r) => r.status === "rejected");
      expect(ok).toHaveLength(1);
      expect(failed).toHaveLength(1);
      expect((failed[0] as PromiseRejectedResult).reason).toMatchObject({ code: "BAD_TRANSITION" });
      expect((await store.getOrder(order.id))?.status).toBe("New");
      expect(events.filter((e) => e.type === "order.changed")).toHaveLength(1);
      expect(events.filter((e) => e.type === "bill.changed")).toHaveLength(1);
    });
  });

  describe("AI usage", () => {
    const quiet = { bus: { publish() {}, subscribe: () => () => {} } };

    it("reserveAiCall enforces both caps", async () => {
      const prisma = freshClient();
      const store = new PrismaStore(prisma, quiet);
      const day = "2026-12-09";
      expect(await store.reserveAiCall(day, "ip-a", 2, 3)).toBe(true);
      expect(await store.reserveAiCall(day, "ip-a", 2, 3)).toBe(true);
      expect(await store.reserveAiCall(day, "ip-a", 2, 3)).toBe(false);
      expect(await store.reserveAiCall(day, "ip-b", 2, 3)).toBe(true);
      expect(await store.reserveAiCall(day, "ip-b", 2, 3)).toBe(false); // global reached
      // A refusal counts nothing.
      const rows = await prisma.aiUsage.findMany({ where: { day }, orderBy: { key: "asc" } });
      expect(rows.map((r) => [r.key, r.count])).toEqual([
        ["global", 3],
        ["ip:ip-a", 2],
        ["ip:ip-b", 1],
      ]);
      // The next day is fresh.
      expect(await store.reserveAiCall("2026-12-10", "ip-a", 2, 3)).toBe(true);
    });

    it("deletes rows older than 2 days", async () => {
      const prisma = freshClient();
      const store = new PrismaStore(prisma, quiet);
      await store.reserveAiCall("2026-12-06", "ip-a", 20, 300);
      await store.reserveAiCall("2026-12-07", "ip-a", 20, 300);
      await store.reserveAiCall("2026-12-09", "ip-a", 20, 300);
      const days = [...new Set((await prisma.aiUsage.findMany()).map((r) => r.day))].sort();
      expect(days).toEqual(["2026-12-07", "2026-12-09"]);
    });

    it("the global cap is shared across store instances", async () => {
      const url = dbs.freshUrl();
      const a = new PrismaStore(dbs.clientOn(url), quiet);
      const b = new PrismaStore(dbs.clientOn(url), quiet);
      const day = "2026-12-09";
      const results = await Promise.all(
        Array.from({ length: 10 }, (_, n) => (n % 2 ? a : b).reserveAiCall(day, `ip-${n % 3}`, 20, 4)),
      );
      expect(results.filter(Boolean)).toHaveLength(4);
      const global = await dbs.clientOn(url).aiUsage.findUnique({ where: { day_key: { day, key: "global" } } });
      expect(global?.count).toBe(4);
    });
  });
});
