import { describe, expect, it, vi } from "vitest";
import type { Order } from "@/domain/types";
import type { AppEvent } from "./events";
import { createEventFilter, type SessionTableLookup } from "./event-scope";

const order = (tableId: string) => ({ id: "A-001", tableId, sessionId: "sess-x" }) as unknown as Order;
const sessions: Record<string, string> = { "sess-a": "table-4", "sess-b": "table-1" };
const lookup: SessionTableLookup = async (id) => sessions[id] ?? null;

const ALL: AppEvent[] = [
  { type: "order.changed", order: order("table-1") },
  { type: "cart.changed", sessionId: "sess-b" },
  { type: "bill.changed", orderId: "A-001", sessionId: "sess-b" },
  { type: "catalog.changed", kind: "menu" },
  { type: "demo.reset" },
];

describe("createEventFilter", () => {
  it("staff see every event", async () => {
    const allow = createEventFilter({ kind: "staff" }, lookup);
    for (const e of ALL) expect(await allow(e), e.type).toBe(true);
  });

  it("a table sees its own orders, carts and bills only", async () => {
    const allow = createEventFilter({ kind: "table", tableId: "table-4" }, lookup);
    expect(await allow({ type: "order.changed", order: order("table-4") })).toBe(true);
    expect(await allow({ type: "order.changed", order: order("table-1") })).toBe(false);
    expect(await allow({ type: "cart.changed", sessionId: "sess-a" })).toBe(true);
    expect(await allow({ type: "cart.changed", sessionId: "sess-b" })).toBe(false);
    expect(await allow({ type: "bill.changed", orderId: "A-001", sessionId: "sess-a" })).toBe(true);
    expect(await allow({ type: "bill.changed", orderId: "A-002", sessionId: "sess-b" })).toBe(false);
    expect(await allow({ type: "demo.reset" })).toBe(false);
  });

  it("catalog changes reach everyone", async () => {
    const allow = createEventFilter({ kind: "table", tableId: "table-9" }, lookup);
    expect(await allow({ type: "catalog.changed", kind: "tables" })).toBe(true);
  });

  it("session lookups are memoised per filter, and unknown sessions are hidden", async () => {
    const spy = vi.fn(lookup);
    const allow = createEventFilter({ kind: "table", tableId: "table-4" }, spy);
    expect(await allow({ type: "cart.changed", sessionId: "sess-a" })).toBe(true);
    expect(await allow({ type: "cart.changed", sessionId: "sess-a" })).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(await allow({ type: "cart.changed", sessionId: "sess-zz" })).toBe(false);
    expect(await allow({ type: "bill.changed", orderId: "A-1", sessionId: "sess-zz" })).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
