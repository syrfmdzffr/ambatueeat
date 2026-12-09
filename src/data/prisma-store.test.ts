// @vitest-environment node
// Runs the shared DataStore contract against PrismaStore on real SQLite files.
// The schema is pushed and seeded once into a template file; each case gets its own copy.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createPrismaClient } from "./prisma-client";
import { PrismaStore, seedDatabase } from "./prisma-store";
import { runStoreContract } from "./store.contract";
import type { AppEvent } from "@/realtime/events";
import { serverBus } from "@/realtime/server-bus";

const root = path.resolve(__dirname, "../..");
let dir = "";
let template = "";
let caseNo = 0;
const open: PrismaClient[] = [];

function pushSchema(file: string): void {
  execFileSync(process.execPath, [path.join(root, "node_modules/prisma/build/index.js"), "db", "push"], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: `file:${file}` },
    stdio: "pipe",
  });
}

/** A client on a fresh copy of the seeded template database. */
function freshClient(): PrismaClient {
  const file = path.join(dir, `case-${++caseNo}.db`);
  copyFileSync(template, file);
  const prisma = createPrismaClient(`file:${file}`);
  open.push(prisma);
  return prisma;
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "ambatueeat-prisma-"));
  template = path.join(dir, "template.db");
  pushSchema(template);
  const prisma = createPrismaClient(`file:${template}`);
  try {
    await seedDatabase(prisma, new Date());
  } finally {
    await prisma.$disconnect();
  }
}, 60_000);

afterEach(async () => {
  await Promise.all(open.splice(0).map((p) => p.$disconnect()));
});

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

runStoreContract("PrismaStore", async () => new PrismaStore(freshClient()));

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

  it("cancelling sets cancelledAt only", async () => {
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
    expect((await store.getSession(session.id)).session.closedAt).toBeNull();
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
});
