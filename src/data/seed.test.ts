import { afterEach, describe, expect, it, vi } from "vitest";
import { isPaidToday, kitchenLines, kitchenTimer } from "@/domain/kitchen";
import { calcTotals } from "@/domain/pricing";
import { isPromoUsable } from "@/domain/promo";
import { buildSeed } from "./seed";

const fixedDate = new Date("2026-12-09T06:00:00.000Z"); // 2pm in Kuala Lumpur
const seed = buildSeed(fixedDate);
const byName = (nameEn: string) => {
  const item = seed.items.find((i) => i.nameEn === nameEn);
  if (!item) throw new Error(`missing item ${nameEn}`);
  return item;
};
const seqOf = (id: string) => Number(id.slice(2));

describe("buildSeed", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("is deterministic for the same date and seed", () => {
    expect(buildSeed(fixedDate)).toEqual(buildSeed(fixedDate));
  });

  it("does not use Math.random", () => {
    const spy = vi.spyOn(Math, "random");
    buildSeed(fixedDate, 7);
    expect(spy).not.toHaveBeenCalled();
  });

  it("has 25 items, 12 tables and 4 categories", () => {
    expect(seed.items).toHaveLength(25);
    expect(seed.tables).toHaveLength(12);
    expect(seed.categories).toHaveLength(4);
    expect(seed.tables.map((t) => t.name)).toEqual(
      Array.from({ length: 12 }, (_, i) => `Table ${i + 1}`),
    );
    for (const t of seed.tables) expect(t.qrToken).toMatch(/^[a-z0-9]{10}$/);
    expect(new Set(seed.tables.map((t) => t.qrToken)).size).toBe(12);
  });

  it("includes the pinned dishes at their prices", () => {
    expect(byName("Nasi Lemak Ayam").priceSen).toBe(1290);
    expect(byName("Nasi Pad Kra Pao").priceSen).toBe(1350);
    expect(byName("Asam Pedas Ikan").priceSen).toBe(1590);
    expect(byName("Beef Tom Yum").priceSen).toBe(1490);
    expect(byName("Teh Tarik").priceSen).toBe(350);
    const categoryIds = new Set(seed.categories.map((c) => c.id));
    for (const item of seed.items) {
      expect(categoryIds.has(item.categoryId)).toBe(true);
      expect(item.nameBm).not.toBe("");
      expect(item.descEn).not.toBe("");
      expect(item.descBm).not.toBe("");
    }
  });

  it("has RAYA10 usable and MERDEKA20 expired", () => {
    const raya = seed.promotions.find((p) => p.code === "RAYA10") ?? null;
    const merdeka = seed.promotions.find((p) => p.code === "MERDEKA20") ?? null;
    expect(raya?.percent).toBe(10);
    expect(merdeka?.percent).toBe(20);
    expect(isPromoUsable(raya, fixedDate)).toBe(true);
    expect(isPromoUsable(merdeka, fixedDate)).toBe(false);
  });

  it("has the four employees", () => {
    expect(seed.employees.map((e) => [e.name, e.role])).toEqual([
      ["Asyraf", "Owner"],
      ["Zahid", "FullTime"],
      ["Nabil", "FullTime"],
      ["Aina", "PartTime"],
    ]);
  });

  it("gives every order totals equal to calcTotals", () => {
    for (const order of seed.orders) {
      const promo = seed.promotions.find((p) => p.id === order.promoId);
      const { subtotalSen, serviceSen, discountSen, totalSen } = order;
      expect({ subtotalSen, serviceSen, discountSen, totalSen }).toEqual(
        calcTotals(order.items, promo?.percent ?? null),
      );
    }
  });

  it("orders Served timestamps paidAt <= cookingAt <= readyAt <= servedAt, all before now", () => {
    const served = seed.orders.filter((o) => o.status === "Served");
    expect(served.length).toBeGreaterThan(0);
    for (const o of served) {
      const t = [o.createdAt, o.paidAt, o.cookingAt, o.readyAt, o.servedAt].map((s) =>
        Date.parse(s ?? ""),
      );
      for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThanOrEqual(t[i - 1]);
      expect(t[4]).toBeLessThanOrEqual(fixedDate.getTime());
    }
  });

  it("covers about 30 days at a plausible volume", () => {
    const served = seed.orders.filter((o) => o.status === "Served");
    const oldest = Math.min(...served.map((o) => Date.parse(o.createdAt)));
    const days = (fixedDate.getTime() - oldest) / 86_400_000;
    expect(days).toBeGreaterThan(29);
    expect(days).toBeLessThanOrEqual(31);
    const perDay = served.length / 30;
    expect(perDay).toBeGreaterThanOrEqual(25);
    expect(perDay).toBeLessThanOrEqual(60);
  });

  it("has one live New, Cooking and Ready order today", () => {
    for (const status of ["New", "Cooking", "Ready"] as const) {
      const live = seed.orders.filter((o) => o.status === status);
      expect(live).toHaveLength(1);
      expect(Date.parse(live[0].createdAt)).toBeLessThanOrEqual(fixedDate.getTime());
      expect(fixedDate.getTime() - Date.parse(live[0].createdAt)).toBeLessThan(3_600_000);
    }
  });

  it("orders Nasi Lemak Ayam with Teh Tarik at least 60% of the time", () => {
    const nla = byName("Nasi Lemak Ayam").id;
    const tt = byName("Teh Tarik").id;
    const withNla = seed.orders.filter((o) => o.items.some((i) => i.itemId === nla));
    expect(withNla.length).toBeGreaterThan(0);
    const withBoth = withNla.filter((o) => o.items.some((i) => i.itemId === tt));
    expect(withBoth.length / withNla.length).toBeGreaterThanOrEqual(0.6);
  });

  it("uses unique A-### ids and nextOrderSeq above the highest in use", () => {
    const ids = seed.orders.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^A-\d{3,}$/);
    expect(seed.nextOrderSeq).toBeGreaterThan(Math.max(...ids.map(seqOf)));
  });
  it("live orders look sensible on the kitchen board", () => {
    const now = fixedDate.getTime();
    const one = (status: "New" | "Cooking" | "Ready") => {
      const found = seed.orders.filter((o) => o.status === status);
      expect(found).toHaveLength(1);
      return found[0];
    };
    const newOrder = one("New");
    const cooking = one("Cooking");
    const ready = one("Ready");
    expect([newOrder.tableId, cooking.tableId, ready.tableId]).toEqual(["table-3", "table-7", "table-10"]);
    for (const id of ["table-3", "table-7", "table-10"]) {
      expect(seed.tables.find((t) => t.id === id)?.status).toBe("Occupied");
    }

    for (const o of [newOrder, cooking, ready]) {
      const t = [o.createdAt, o.paidAt, o.cookingAt, o.readyAt]
        .filter((s): s is string => s !== null)
        .map((s) => Date.parse(s));
      expect(o.paidAt).not.toBeNull();
      for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThanOrEqual(t[i - 1]);
      expect(t[t.length - 1]).toBeLessThanOrEqual(now);
      expect(isPaidToday(o, fixedDate)).toBe(true);
      expect(o.items.every((i) => i.participantId === null)).toBe(true);
    }

    expect(kitchenTimer(newOrder, seed.items, fixedDate)).toMatchObject({ elapsedSec: 120, tone: "ok" });
    expect(kitchenTimer(cooking, seed.items, fixedDate)).toMatchObject({
      elapsedSec: 600,
      targetSec: 720,
      tone: "warn",
    });
    expect(kitchenTimer(ready, seed.items, fixedDate)).toMatchObject({
      elapsedSec: 240,
      cookedInSec: 660,
      tone: "ok",
    });
    expect(kitchenLines(newOrder, seed.items, "en")).toMatchObject([
      { name: "Nasi Lemak Ayam", qty: 2, notes: [{ qty: 1, remarks: "Kurang pedas" }] },
      { name: "Teh Tarik", qty: 2, notes: [{ qty: 2, remarks: "Kurang manis" }] },
    ]);
  });

  it("history is unchanged by the live orders", () => {
    // Pinned from the seed before the live orders got fixed contents.
    const served = seed.orders.filter((o) => o.status === "Served");
    expect(served).toHaveLength(1122);
    expect([served[0].createdAt, served[0].totalSen]).toEqual(["2026-11-09T06:10:15.002Z", 3864]);
    const last = served[served.length - 1];
    expect([last.createdAt, last.totalSen]).toEqual(["2026-12-09T05:23:28.202Z", 1880]);
  });
});
