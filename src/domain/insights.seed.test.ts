import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { computeInsights, delta, isCountedOrder, pairRules, publicPairs, suggestPairs, insightWindows } from "./insights";

const INSIGHTS_NOW = new Date("2026-12-09T11:00:00.000Z"); // Wednesday 7 PM in Kuala Lumpur
const seed = buildSeed(INSIGHTS_NOW);
const { orders, items } = seed;
const month = computeInsights(orders, items, { preset: "30d" }, INSIGHTS_NOW)!;

describe("insights over the seed", () => {
  it("computeInsights over 30 days names the seed's best and slowest sellers", () => {
    expect(month.sellers.best[0].itemId).toBe("item-teh-tarik");
    expect(month.sellers.best[1].itemId).toBe("item-nasi-lemak-ayam");
    expect(month.sellers.slowest[0].itemId).toBe("item-sambal-sotong");
    expect(month.sellers.best).toHaveLength(5);
    expect(month.sellers.slowest).toHaveLength(5);
  });

  it("the seed's slow dishes are late", () => {
    const firstTwo = month.prep.slice(0, 2);
    expect(new Set(firstTwo.map((r) => r.itemId))).toEqual(
      new Set(["item-siakap-tiga-rasa", "item-asam-pedas-ikan"]),
    );
    expect(firstTwo.every((r) => r.tone === "late")).toBe(true);
    expect(month.prep.find((r) => r.itemId === "item-nasi-lemak-ayam")?.tone).not.toBe("late");
  });

  it("Nasi Lemak pairs with Teh Tarik", () => {
    expect(month.pairs[0]).toMatchObject({ itemId: "item-nasi-lemak-ayam", withItemId: "item-teh-tarik" });
    expect(month.pairs[0].confidence).toBeGreaterThanOrEqual(0.6);
    expect(month.pairs.length).toBeLessThanOrEqual(6);
    const rules = pairRules(orders, insightWindows({ preset: "30d" }, INSIGHTS_NOW)!.current);
    expect(suggestPairs(publicPairs(rules, items), ["item-nasi-lemak-ayam"], items)[0].id).toBe("item-teh-tarik");
  });

  it("the heatmap shows lunch and dinner peaks and busier weekends", () => {
    const h = month.heatmap;
    const col = (hour: number) => h.reduce((s, row) => s + row[hour], 0);
    expect(col(12) + col(13)).toBeGreaterThan(col(15) + col(16));
    const rowSum = (d: number) => h[d].reduce((s, n) => s + n, 0);
    const weekend = (rowSum(5) + rowSum(6)) / 2;
    const weekdays = [0, 1, 2, 3, 4].reduce((s, d) => s + rowSum(d), 0) / 5;
    expect(weekend).toBeGreaterThan(weekdays);
  });

  it("today's KPIs include the three live orders", () => {
    const today = computeInsights(orders, items, { preset: "today" }, INSIGHTS_NOW)!;
    const since = Date.parse("2026-12-08T16:00:00.000Z");
    const expected = orders.filter((o) => isCountedOrder(o) && Date.parse(o.createdAt) >= since).length;
    expect(expected).toBeGreaterThanOrEqual(3);
    expect(today.kpis.orders).toBe(expected);
    expect(today.previousKpis.orders).toBeGreaterThan(0);
    expect(today.compare).toBe("sameWeekdayLastWeek");
  });

  it("30 days has no earlier data to compare", () => {
    expect(delta(month.kpis.salesSen, month.previousKpis.salesSen)).toBeNull();
  });
});
