import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import {
  formatElapsed,
  isPaidToday,
  kitchenColumns,
  kitchenLines,
  kitchenTimer,
  newArrivals,
  prepTargetSec,
  timerTone,
} from "./kitchen";
import { mytDayStart } from "./myt";
import type { Order, OrderItem } from "./types";

const NOW = new Date("2026-12-09T11:00:00.000Z"); // 7pm in Kuala Lumpur
const items = buildSeed(NOW).items;

const NLA = "item-nasi-lemak-ayam";
const TT = "item-teh-tarik";
const BTY = "item-beef-tom-yum";
const SIAKAP = "item-siakap-tiga-rasa";

const line = (itemId: string, qty = 1, remarks = ""): OrderItem => ({
  itemId,
  participantId: null,
  qty,
  unitPriceSen: 100,
  remarks,
});

const order = (over: Partial<Order> = {}): Order => ({
  id: "A-041",
  tableId: "table-3",
  sessionId: null,
  status: "New",
  promoId: null,
  items: [line(BTY)],
  subtotalSen: 100,
  serviceSen: 5,
  discountSen: 0,
  totalSen: 105,
  createdAt: "2026-12-09T10:49:00.000Z",
  paidAt: "2026-12-09T10:50:00.000Z",
  cookingAt: null,
  readyAt: null,
  servedAt: null,
  cancelledAt: null,
  ...over,
});

describe("kitchen domain", () => {
  it("mytDayStart is Malaysia midnight", () => {
    expect(mytDayStart(Date.parse("2026-12-09T11:00:00Z"))).toBe(Date.parse("2026-12-08T16:00:00Z"));
  });

  it("prepTargetSec uses the slowest known dish", () => {
    expect(prepTargetSec({ items: [line(BTY), line(TT)] }, items)).toBe(720);
    expect(prepTargetSec({ items: [line(TT), line("item-gone")] }, items)).toBe(180);
    expect(prepTargetSec({ items: [line("item-gone")] }, items)).toBe(0);
  });

  it("timerTone switches at 75% and past the target", () => {
    expect(timerTone(539, 720)).toBe("ok");
    expect(timerTone(540, 720)).toBe("warn");
    expect(timerTone(720, 720)).toBe("warn");
    expect(timerTone(721, 720)).toBe("late");
    expect(timerTone(5000, 0)).toBe("ok");
  });

  it("kitchenTimer counts from paidAt for New and Cooking", () => {
    const o = order({ status: "Cooking", cookingAt: "2026-12-09T10:52:00.000Z" });
    expect(kitchenTimer(o, items, NOW)).toEqual({
      elapsedSec: 600,
      targetSec: 720,
      tone: "warn",
      cookedInSec: null,
    });
    expect(kitchenTimer(order(), items, NOW).elapsedSec).toBe(600);
  });

  it("Ready keeps its cooked-in tone while the wait counts up", () => {
    const o = order({
      status: "Ready",
      items: [line(SIAKAP)],
      paidAt: "2026-12-09T10:45:00.000Z",
      cookingAt: "2026-12-09T10:46:00.000Z",
      readyAt: "2026-12-09T10:56:00.000Z",
    });
    expect(kitchenTimer(o, items, NOW)).toEqual({
      elapsedSec: 240,
      targetSec: 1080,
      tone: "ok",
      cookedInSec: 660,
    });
    const later = kitchenTimer(o, items, new Date("2026-12-09T12:00:00.000Z"));
    expect(later.tone).toBe("ok");
    expect(later.elapsedSec).toBe(3840);
  });

  it("clamps a future paidAt to 0", () => {
    const future = order({ paidAt: new Date(NOW.getTime() + 5000).toISOString() });
    expect(kitchenTimer(future, items, NOW).elapsedSec).toBe(0);
    const unpaid = kitchenTimer(order({ paidAt: null }), items, NOW);
    expect(unpaid.elapsedSec).toBe(0);
    expect(unpaid.tone).toBe("ok");
    expect(unpaid.cookedInSec).toBeNull();
  });

  it("formatElapsed", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(58)).toBe("0:58");
    expect(formatElapsed(800)).toBe("13:20");
    expect(formatElapsed(3599)).toBe("59:59");
    expect(formatElapsed(3600)).toBe("1h 00m");
    expect(formatElapsed(3900)).toBe("1h 05m");
    expect(formatElapsed(93784)).toBe("26h 03m");
  });

  it("isPaidToday uses Malaysia midnight", () => {
    expect(isPaidToday({ paidAt: "2026-12-08T23:30:00.000Z" }, NOW)).toBe(true);
    expect(isPaidToday({ paidAt: "2026-12-08T16:00:00.000Z" }, NOW)).toBe(true);
    expect(isPaidToday({ paidAt: "2026-12-08T15:59:59.000Z" }, NOW)).toBe(false);
    expect(isPaidToday({ paidAt: null }, NOW)).toBe(false);
  });

  it("kitchenColumns splits, filters and sorts oldest first", () => {
    const orders = [
      order({ id: "A-012", paidAt: "2026-12-09T10:55:00.000Z" }),
      order({ id: "A-010", paidAt: "2026-12-09T10:40:00.000Z" }),
      order({ id: "A-009", paidAt: "2026-12-09T10:50:00.000Z" }),
      order({ id: "A-011", paidAt: "2026-12-09T10:55:00.000Z" }),
      order({ id: "A-001", paidAt: "2026-12-08T15:00:00.000Z" }), // 11pm yesterday in KL
      order({ id: "A-005", status: "Cooking", paidAt: "2026-12-09T10:30:00.000Z" }),
      order({ id: "A-004", status: "Ready", paidAt: "2026-12-09T10:20:00.000Z" }),
      order({ id: "A-003", status: "Served", paidAt: "2026-12-09T10:10:00.000Z" }),
      order({ id: "A-013", status: "PendingPayment", paidAt: null }),
      order({ id: "A-002", status: "Cancelled", paidAt: "2026-12-09T10:05:00.000Z" }),
    ];
    const ids = (c: Order[]) => c.map((o) => o.id);

    const all = kitchenColumns(orders, "all", NOW);
    expect(ids(all.New)).toEqual(["A-001", "A-010", "A-009", "A-011", "A-012"]);
    expect(ids(all.Cooking)).toEqual(["A-005"]);
    expect(ids(all.Ready)).toEqual(["A-004"]);
    expect(Object.keys(all)).toEqual(["New", "Cooking", "Ready"]);

    const today = kitchenColumns(orders, "today", NOW);
    expect(ids(today.New)).toEqual(["A-010", "A-009", "A-011", "A-012"]);
    expect(ids(today.Cooking)).toEqual(["A-005"]);
    expect(ids(today.Ready)).toEqual(["A-004"]);
  });

  it("kitchenLines merges a dish and keeps its remarks", () => {
    const input = { items: [line(NLA, 1, ""), line(NLA, 1, "Kurang pedas"), line(TT, 2, " Kurang manis ")] };
    expect(kitchenLines(input, items, "en")).toEqual([
      { itemId: NLA, name: "Nasi Lemak Ayam", qty: 2, notes: [{ qty: 1, remarks: "Kurang pedas" }] },
      { itemId: TT, name: "Teh Tarik", qty: 2, notes: [{ qty: 2, remarks: "Kurang manis" }] },
    ]);
    expect(
      kitchenLines({ items: [line(NLA, 1, "Kurang pedas"), line(NLA, 1, "Kurang pedas")] }, items, "en"),
    ).toEqual([{ itemId: NLA, name: "Nasi Lemak Ayam", qty: 2, notes: [{ qty: 2, remarks: "Kurang pedas" }] }]);
    expect(kitchenLines({ items: [line(BTY)] }, items, "bm")[0].name).toBe("Tom Yum Daging");
    expect(kitchenLines({ items: [line("item-gone")] }, items, "en")[0].name).toBe("item-gone");
  });

  it("newArrivals ignores the first load and orders that only changed column", () => {
    const a = order({ id: "A-001" });
    const b = order({ id: "A-002" });
    const c = order({ id: "A-003", status: "Cooking" });
    expect(newArrivals(null, [a])).toEqual([]);
    expect(newArrivals(new Set(["A-001"]), [a, b, c])).toEqual([b]);
    expect(newArrivals(new Set(["A-001", "A-002"]), [{ ...a, status: "Cooking" }, b])).toEqual([]);
  });
});
