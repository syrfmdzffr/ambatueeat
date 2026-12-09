import { afterEach, describe, expect, it, vi } from "vitest";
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
});
