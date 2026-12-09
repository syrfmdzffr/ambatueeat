import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import { createBrowserBus } from "./browser-bus";
import { isAppEvent, type AppEvent, type EventBus } from "./events";

const fixedNow = () => new Date("2026-12-09T06:00:00.000Z");

let channelNo = 0;
const uniqueChannel = () => `ambatueeat-test-${process.pid}-${++channelNo}`;
const buses: { close(): void }[] = [];
function bus(name = uniqueChannel()) {
  const b = createBrowserBus(name);
  buses.push(b);
  return b;
}

/** Lets BroadcastChannel messages (delivered as tasks) arrive. */
const flush = () => new Promise((r) => setTimeout(r, 50));

afterEach(() => {
  buses.splice(0).forEach((b) => b.close());
  vi.unstubAllGlobals();
});

async function paidOrderWith(store: BrowserStore) {
  const table = (await store.listTables()).find((t) => t.status === "Available");
  if (!table) throw new Error("no Available table");
  const session = await store.openSession(table.id);
  const p = await store.joinSession(session.id, "Aina");
  const [item] = await store.listItems();
  await store.setCartLine(session.id, p.id, item.id, 2);
  const order = await store.createOrder(session.id);
  return { session, order };
}

describe("createBrowserBus", () => {
  it("delivers a published event to a subscriber exactly once", async () => {
    const b = bus();
    const fn = vi.fn();
    b.subscribe(fn);
    b.publish({ type: "demo.reset" });
    await flush();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ type: "demo.reset" });
  });

  it("stops delivery after unsubscribe", async () => {
    const b = bus();
    const fn = vi.fn();
    const off = b.subscribe(fn);
    off();
    off(); // idempotent
    b.publish({ type: "demo.reset" });
    await flush();
    expect(fn).not.toHaveBeenCalled();
  });

  it("works without BroadcastChannel", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    expect(globalThis.BroadcastChannel).toBeUndefined();
    const b = bus();
    const fn = vi.fn();
    expect(() => b.subscribe(fn)).not.toThrow();
    expect(() => b.publish({ type: "cart.changed", sessionId: "s1" })).not.toThrow();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(() => b.close()).not.toThrow();
  });

  it("delivers across instances once, and to the sender's own listeners once", async () => {
    expect(typeof BroadcastChannel).toBe("function");
    const name = uniqueChannel();
    const a = bus(name);
    const other = bus(name);
    const onA = vi.fn();
    const onOther = vi.fn();
    a.subscribe(onA);
    other.subscribe(onOther);
    a.publish({ type: "cart.changed", sessionId: "s1" });
    await flush();
    expect(onA).toHaveBeenCalledTimes(1);
    expect(onOther).toHaveBeenCalledTimes(1);
    expect(onOther).toHaveBeenCalledWith({ type: "cart.changed", sessionId: "s1" });
  });

  it("keeps delivering to other listeners when one throws", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const b = bus();
    const good = vi.fn();
    b.subscribe(() => {
      throw new Error("boom");
    });
    b.subscribe(good);
    expect(() => b.publish({ type: "demo.reset" })).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("delivers nothing after close", async () => {
    const b = bus();
    const fn = vi.fn();
    b.subscribe(fn);
    b.close();
    b.close();
    b.publish({ type: "demo.reset" });
    await flush();
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("isAppEvent", () => {
  it("isAppEvent accepts bill.changed and rejects one without sessionId", () => {
    expect(isAppEvent({ type: "bill.changed", orderId: "A-041", sessionId: "s1" })).toBe(true);
    expect(isAppEvent({ type: "bill.changed", orderId: "A-041" })).toBe(false);
    expect(isAppEvent({ type: "bill.changed", sessionId: "s1" })).toBe(false);
    expect(isAppEvent({ type: "bill.changed", orderId: 41, sessionId: "s1" })).toBe(false);
  });
});

describe("BrowserStore with a bus", () => {
  function recordingBus(): EventBus & { events: AppEvent[] } {
    const events: AppEvent[] = [];
    return { events, publish: (e) => void events.push(e), subscribe: () => () => {} };
  }

  it("emits order.changed on markOrderPaid", async () => {
    const b = bus();
    const store = new BrowserStore({ storage: null, now: fixedNow, bus: b });
    const { order } = await paidOrderWith(store);
    const fn = vi.fn();
    b.subscribe(fn);
    const paid = await store.markOrderPaid(order.id);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ type: "order.changed", order: paid });
    expect(paid.status).toBe("New");
  });

  it("emits cart.changed, order.changed and demo.reset for the matching writes", async () => {
    const rec = recordingBus();
    const store = new BrowserStore({ storage: null, now: fixedNow, bus: rec });
    const { session, order } = await paidOrderWith(store);
    await store.markOrderPaid(order.id);
    await store.updateOrderStatus(order.id, "Cooking");
    store.reset();
    expect(rec.events.map((e) => e.type)).toEqual([
      "cart.changed", // joinSession
      "cart.changed", // setCartLine
      "order.changed", // createOrder
      "order.changed", // markOrderPaid
      "order.changed", // updateOrderStatus
      "demo.reset",
    ]);
    expect(rec.events[0]).toEqual({ type: "cart.changed", sessionId: session.id });
    const last = rec.events[4];
    expect(last.type === "order.changed" && last.order.status).toBe("Cooking");
  });

  it("publishes nothing when a write is rejected", async () => {
    const rec = recordingBus();
    const store = new BrowserStore({ storage: null, now: fixedNow, bus: rec });
    const { order } = await paidOrderWith(store);
    rec.events.length = 0;
    await expect(store.updateOrderStatus(order.id, "Ready")).rejects.toMatchObject({ code: "BAD_TRANSITION" });
    await expect(store.markOrderPaid("A-99999")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(rec.events).toEqual([]);
  });

  it("a throwing bus does not fail a write that succeeded", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const store = new BrowserStore({
      storage: null,
      now: fixedNow,
      bus: {
        publish: () => {
          throw new Error("bus down");
        },
        subscribe: () => () => {},
      },
    });
    const { order } = await paidOrderWith(store);
    await expect(store.markOrderPaid(order.id)).resolves.toMatchObject({ status: "New" });
    spy.mockRestore();
  });
});
