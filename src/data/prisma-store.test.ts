// @vitest-environment node
// Runs the shared DataStore contract against PrismaStore on real SQLite files.
// The schema is pushed and seeded once into a template file; each case gets its own copy.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabases } from "@/test/sqlite-db";
import { PrismaStore, seedDatabase } from "./prisma-store";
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
  },
  // re-enabled in Task 3
  { skipAdmin: true },
);

describe("PrismaStore", () => {
  it("seedDatabase replaces existing data and keeps the order sequence", async () => {
    const prisma = freshClient();
    const store = new PrismaStore(prisma);
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const p = await store.joinSession(session.id, "Aina");
    const [item] = await store.listItems();
    await store.setCartLine(session.id, p.id, item.id, 1);
    const before = (await store.listOrders()).length;
    await store.createOrder(session.id);

    await seedDatabase(prisma, new Date());
    expect(await store.listOrders()).toHaveLength(before);
    await expect(store.getSession(session.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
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
});
