import { describe, expect, it, vi } from "vitest";
import { itemInputOf } from "@/domain/admin-input";
import { pairRules } from "@/domain/insights";
import type { AppEvent, EventBus } from "@/realtime/events";
import { BrowserStore, STORAGE_KEY } from "./browser-store";
import { buildSeed } from "./seed";
import { runStoreContract } from "./store.contract";

// pairRules stays real, wrapped in a spy so the memo test can count its runs.
vi.mock("@/domain/insights", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/domain/insights")>();
  return { ...actual, pairRules: vi.fn(actual.pairRules) };
});

const fixedNow = () => new Date("2026-12-09T06:00:00.000Z"); // 2pm in Kuala Lumpur

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
}

/**
 * The contract's clock: 2 PM in Kuala Lumpur, a millisecond later on every read, so an order
 * created "now" is already in the past when the next aggregate reads the clock (windows end
 * at now, exclusive), as it is on a real clock.
 */
let contractTick = 0;
const contractNow = () => new Date(fixedNow().getTime() + contractTick++);

const storageOf = new WeakMap<object, MemoryStorage>();
runStoreContract(
  "BrowserStore",
  async () => {
    const storage = new MemoryStorage();
    const store = new BrowserStore({ storage, now: contractNow });
    storageOf.set(store, storage);
    return store;
  },
  {
    // Edits the persisted copy; the store picks it up on its next read, as it would from another tab.
    async setItemPrice(store, itemId, priceSen) {
      const storage = storageOf.get(store)!;
      const state = JSON.parse(storage.getItem(STORAGE_KEY)!);
      state.items.find((i: { id: string }) => i.id === itemId).priceSen = priceSen;
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    },
    now: contractNow,
  },
);

async function placePaidOrder(store: BrowserStore) {
  const table = (await store.listTables()).find((t) => t.status === "Available");
  if (!table) throw new Error("no Available table");
  const session = await store.openSession(table.id);
  const p = await store.joinSession(session.id, "Aina");
  const [item] = await store.listItems();
  await store.setCartLine(session.id, p.id, item.id, 2);
  return store.markOrderPaid((await store.createOrder(session.id)).id);
}

describe("BrowserStore", () => {
  it("persists across instances", async () => {
    const storage = new MemoryStorage();
    const a = new BrowserStore({ storage, now: fixedNow });
    const order = await placePaidOrder(a);

    const b = new BrowserStore({ storage, now: fixedNow });
    expect(await b.getOrder(order.id)).toEqual(order);
    expect(await b.listOrders()).toEqual(await a.listOrders());
    const raw = JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}");
    expect(raw.version).toBe(4);
    expect(raw.seededAt).toBe(fixedNow().toISOString());
  });

  it("sees writes made by another instance on the same storage", async () => {
    const storage = new MemoryStorage();
    const a = new BrowserStore({ storage, now: fixedNow });
    const b = new BrowserStore({ storage, now: fixedNow });
    await a.listOrders();
    const order = await placePaidOrder(b);
    expect(await a.getOrder(order.id)).toEqual(order);
  });

  it.each(["{not json", '{"version":0}', '{"version":1}', '{"version":2}', '{"version":3}', "null", "[]"])(
    "recovers from corrupt storage: %s",
    async (raw) => {
      const storage = new MemoryStorage();
      storage.setItem(STORAGE_KEY, raw);
      const store = new BrowserStore({ storage, now: fixedNow });
      const seed = buildSeed(fixedNow());
      expect(await store.listItems()).toEqual(seed.items);
      expect(await store.listOrders()).toHaveLength(seed.orders.length);
      expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}").version).toBe(4);
    },
  );

  it("reset restores seed", async () => {
    const storage = new MemoryStorage();
    const store = new BrowserStore({ storage, now: fixedNow });
    const seed = buildSeed(fixedNow());
    const order = await placePaidOrder(store);
    expect(await store.listOrders()).toHaveLength(seed.orders.length + 1);

    store.reset();
    expect(await store.getOrder(order.id)).toBeNull();
    expect(await store.listOrders()).toHaveLength(seed.orders.length);
    expect(await store.listTables()).toEqual(seed.tables);
    const again = new BrowserStore({ storage, now: fixedNow });
    expect(await again.getOrder(order.id)).toBeNull();
  });

  it("works with storage null", async () => {
    const store = new BrowserStore({ storage: null, now: fixedNow });
    const order = await placePaidOrder(store);
    expect((await store.getOrder(order.id))?.status).toBe("New");
  });

  it("keeps working when storage writes throw", async () => {
    const storage = new MemoryStorage();
    storage.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    const store = new BrowserStore({ storage, now: fixedNow });
    const order = await placePaidOrder(store);
    expect((await store.getOrder(order.id))?.status).toBe("New");
  });

  it("does not leak internal state through returned objects", async () => {
    const store = new BrowserStore({ storage: null, now: fixedNow });
    const [table] = await store.listTables();
    table.status = "Occupied";
    table.name = "Hacked";
    expect((await store.listTables())[0].name).toBe("Table 1");
  });

  it("breaks createdAt ties by order sequence, newest first", async () => {
    const store = new BrowserStore({ storage: null, now: fixedNow });
    const first = await placePaidOrder(store);
    const second = await placePaidOrder(store);
    const ids = (await store.listOrders({ statuses: ["New"] })).map((o) => o.id);
    expect(ids.indexOf(second.id)).toBeLessThan(ids.indexOf(first.id));
  });

  it("publishes bill.changed and order.changed when the last share is paid", async () => {
    const events: AppEvent[] = [];
    const bus: EventBus = { publish: (e) => void events.push(e), subscribe: () => () => {} };
    const store = new BrowserStore({ storage: null, now: fixedNow, bus });
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const aina = await store.joinSession(session.id, "Aina");
    const nabil = await store.joinSession(session.id, "Nabil");
    const [first, second] = await store.listItems();
    await store.setCartLine(session.id, aina.id, first.id, 1);
    await store.setCartLine(session.id, nabil.id, second.id, 1);
    const order = await store.createOrder(session.id);
    events.length = 0;

    const shares = await store.setBillShares(order.id, "equal");
    expect(events).toEqual([{ type: "bill.changed", orderId: order.id, sessionId: session.id }]);
    events.length = 0;

    await store.payBillShare(shares[0].id);
    expect(events).toEqual([{ type: "bill.changed", orderId: order.id, sessionId: session.id }]);
    events.length = 0;

    const { order: paid } = await store.payBillShare(shares[1].id);
    expect(paid.status).toBe("New");
    expect(events).toEqual([
      { type: "bill.changed", orderId: order.id, sessionId: session.id },
      { type: "order.changed", order: paid },
    ]);
    events.length = 0;

    await expect(store.payBillShare(shares[1].id)).rejects.toMatchObject({ code: "BAD_TRANSITION" });
    expect(events).toEqual([]);
  });

  it("admin writes announce catalog.changed", async () => {
    const events: AppEvent[] = [];
    const bus: EventBus = { publish: (e) => void events.push(e), subscribe: () => () => {} };
    const store = new BrowserStore({ storage: null, now: fixedNow, bus });
    const expectOne = async (write: () => Promise<unknown>, kind: string) => {
      events.length = 0;
      await write();
      expect(events).toEqual([{ type: "catalog.changed", kind }]);
    };

    const [item] = await store.listItems();
    const input = itemInputOf(item);
    await expectOne(() => store.createItem({ ...input, nameEn: "Nasi Kerabu" }), "menu");
    await expectOne(() => store.setItemAvailable(item.id, false), "menu");
    await expectOne(() => store.createCategory({ nameEn: "Desserts", nameBm: "Pencuci mulut", sortOrder: 5 }), "menu");
    await expectOne(() => store.createTable({ name: "Patio 1" }), "tables");
    await expectOne(
      () =>
        store.createPromotion({
          code: "EID15",
          percent: 15,
          validFrom: "2026-12-01T00:00:00.000Z",
          validTo: "2026-12-31T00:00:00.000Z",
          active: true,
        }),
      "promotions",
    );
    await expectOne(
      () => store.createEmployee({ name: "Siti", role: "PartTime", type: "PartTime", hourlyRateSen: 1200 }),
      "staff",
    );

    // A refused write publishes nothing.
    events.length = 0;
    await expect(store.createTable({ name: "Table 1" })).rejects.toMatchObject({ code: "DUPLICATE" });
    await expect(store.createItem({ ...input, priceSen: 0 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(store.deleteEmployee("emp-asyraf")).rejects.toMatchObject({ code: "LAST_OWNER" });
    expect(events).toEqual([]);
  });

  it("deleting an item in a cart announces the cart change too", async () => {
    const events: AppEvent[] = [];
    const bus: EventBus = { publish: (e) => void events.push(e), subscribe: () => () => {} };
    const store = new BrowserStore({ storage: null, now: fixedNow, bus });
    const [first] = await store.listItems();
    const item = await store.createItem({ ...itemInputOf(first), nameEn: "Nasi Kerabu" });
    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const p = await store.joinSession(session.id, "Aina");
    await store.setCartLine(session.id, p.id, item.id, 1);
    events.length = 0;

    await store.deleteItem(item.id);
    expect(events).toEqual([
      { type: "catalog.changed", kind: "menu" },
      { type: "cart.changed", sessionId: session.id },
    ]);
  });

  it("aggregates do not change what is stored", async () => {
    const storage = new MemoryStorage();
    const store = new BrowserStore({ storage, now: fixedNow });
    await placePaidOrder(store);
    const before = storage.getItem(STORAGE_KEY);
    expect(before).not.toBeNull();
    await store.getInsights({ preset: "30d" });
    await store.getPairings();
    await store.getKitchenStats();
    expect(storage.getItem(STORAGE_KEY)).toBe(before);
  });

  it("pairings are memoised until an order changes", async () => {
    const store = new BrowserStore({ storage: new MemoryStorage(), now: fixedNow });
    const order = await placePaidOrder(store);
    await store.updateOrderStatus(order.id, "Cancelled");
    const pendingTable = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(pendingTable.id);
    const p = await store.joinSession(session.id, "Aina");
    const [item] = await store.listItems();
    await store.setCartLine(session.id, p.id, item.id, 1);
    const pending = await store.createOrder(session.id);

    const spy = vi.mocked(pairRules);
    spy.mockClear();
    const first = await store.getPairings();
    expect(await store.getPairings()).toEqual(first);
    expect(spy).toHaveBeenCalledTimes(1);

    // Paying changes no order count or id, yet the pairs must be recomputed.
    await store.markOrderPaid(pending.id);
    await store.getPairings();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  describe("stale seed", () => {
    /** A clock the test can move, and a bus that records what the store publishes. */
    function setup(startIso: string) {
      let now = new Date(startIso);
      const events: AppEvent[] = [];
      const bus: EventBus = { publish: (e) => void events.push(e), subscribe: () => () => {} };
      const storage = new MemoryStorage();
      const clock = () => now;
      const setNow = (iso: string) => {
        now = new Date(iso);
      };
      return { storage, bus, events, clock, setNow };
    }

    it("reseeds on the next Malaysia-time day and publishes demo.reset", async () => {
      // 23:00 on 9 Dec in Kuala Lumpur.
      const { storage, bus, events, clock, setNow } = setup("2026-12-09T15:00:00.000Z");
      const store = new BrowserStore({ storage, now: clock, bus });
      const order = await placePaidOrder(store);
      events.length = 0;

      // 00:30 on 10 Dec in Kuala Lumpur, still 9 Dec in UTC.
      setNow("2026-12-09T16:30:00.000Z");
      expect(await store.getOrder(order.id)).not.toEqual(order);
      expect(await store.listOrders()).toHaveLength(buildSeed(clock()).orders.length);
      expect(await store.listTables()).toEqual(buildSeed(clock()).tables);
      expect(events).toEqual([{ type: "demo.reset" }]);
      expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}").seededAt).toBe("2026-12-09T16:30:00.000Z");

      // Once reseeded, it stays put for the rest of the day.
      await store.listOrders();
      expect(events).toHaveLength(1);
    });

    it("keeps the data within the same Malaysia-time day, even across a UTC midnight", async () => {
      // 01:00 on 9 Dec in Kuala Lumpur (8 Dec in UTC).
      const { storage, bus, events, clock, setNow } = setup("2026-12-08T17:00:00.000Z");
      const store = new BrowserStore({ storage, now: clock, bus });
      const order = await placePaidOrder(store);
      events.length = 0;

      // 23:59 on 9 Dec in Kuala Lumpur.
      setNow("2026-12-09T15:59:00.000Z");
      expect(await store.getOrder(order.id)).not.toBeNull();
      const other = new BrowserStore({ storage, now: clock, bus });
      expect(await other.getOrder(order.id)).not.toBeNull();
      expect(events).toEqual([]);
    });

    it("reseeds stale data written by another tab on load", async () => {
      const { storage, clock, setNow } = setup("2026-12-08T06:00:00.000Z");
      const yesterday = new BrowserStore({ storage, now: clock });
      const order = await placePaidOrder(yesterday);

      setNow("2026-12-09T06:00:00.000Z");
      const events: AppEvent[] = [];
      const today = new BrowserStore({
        storage,
        now: clock,
        bus: { publish: (e) => void events.push(e), subscribe: () => () => {} },
      });
      // The fresh seed may reuse the id for one of its own orders; ours is gone either way.
      expect(await today.getOrder(order.id)).not.toEqual(order);
      expect(await today.listOrders()).toHaveLength(buildSeed(clock()).orders.length);
      expect(await today.listTables()).toEqual(buildSeed(clock()).tables);
      expect(events).toEqual([{ type: "demo.reset" }]);
    });

    it("reseeds in memory-only mode too", async () => {
      const { clock, setNow } = setup("2026-12-08T06:00:00.000Z");
      const store = new BrowserStore({ storage: null, now: clock });
      const order = await placePaidOrder(store);
      setNow("2026-12-09T06:00:00.000Z");
      expect(await store.getOrder(order.id)).not.toEqual(order);
      expect(await store.listOrders()).toHaveLength(buildSeed(clock()).orders.length);
    });

    it("replaces version 1 data that has no seededAt", async () => {
      const { storage, clock } = setup("2026-12-09T06:00:00.000Z");
      const v1 = { version: 1, ...buildSeed(clock()), sessions: [], participants: [], cartLines: [] };
      v1.orders = [];
      storage.setItem(STORAGE_KEY, JSON.stringify(v1));
      const store = new BrowserStore({ storage, now: clock });
      expect(await store.listOrders()).toHaveLength(buildSeed(clock()).orders.length);
      expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}")).toMatchObject({ version: 4, seededAt: clock().toISOString() });
    });

    it("replaces version 2 data", async () => {
      const { storage, clock } = setup("2026-12-09T06:00:00.000Z");
      const v2 = {
        version: 2,
        seededAt: clock().toISOString(),
        ...buildSeed(clock()),
        sessions: [],
        participants: [],
        cartLines: [],
      };
      v2.orders = [];
      storage.setItem(STORAGE_KEY, JSON.stringify(v2));
      const store = new BrowserStore({ storage, now: clock });
      expect(await store.listOrders()).toHaveLength(buildSeed(clock()).orders.length);
      const raw = JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}");
      expect(raw).toMatchObject({ version: 4, billShares: [] });
    });

    it("version 3 data is reseeded", async () => {
      const { storage, clock } = setup("2026-12-09T06:00:00.000Z");
      const seed = buildSeed(clock());
      // Version 3 had no archived flags on items and tables.
      const v3 = {
        version: 3,
        seededAt: clock().toISOString(),
        ...seed,
        items: seed.items.map((item) => ({ ...itemInputOf(item), id: item.id })),
        tables: seed.tables.map((t) => ({ id: t.id, name: t.name, qrToken: t.qrToken, status: t.status })),
        orders: [],
        sessions: [],
        participants: [],
        cartLines: [],
        billShares: [],
      };
      storage.setItem(STORAGE_KEY, JSON.stringify(v3));
      const store = new BrowserStore({ storage, now: clock });
      expect(await store.listOrders()).toHaveLength(seed.orders.length);
      expect(await store.listItems()).toEqual(seed.items);
      expect(JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}").version).toBe(4);
    });
  });
});
