import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import {
  dailyRows,
  delta,
  formatMinSec,
  greetingKey,
  heatLevel,
  heatmap,
  heatmapHours,
  insightWindows,
  kitchenStats,
  kpis,
  median,
  mytWeekdayHour,
  pairRules,
  prepByDish,
  prepTone,
  publicPairs,
  rangeKey,
  sellers,
  suggestPairs,
  type TimeWindow,
} from "./insights";
import { pacingItemId } from "./kitchen";
import { formatRMGrouped } from "./money";
import type { Item, Order, OrderStatus } from "./types";

const INSIGHTS_NOW = new Date("2026-12-09T11:00:00.000Z"); // Wednesday 7 PM in Kuala Lumpur
const MIN = 60_000;
const iso = (t: number) => new Date(t).toISOString();
const at = (s: string) => Date.parse(s);
const seedItems = buildSeed(INSIGHTS_NOW).items;

/** The whole of December 2026 and late November, wide enough for every fixture. */
const WIDE: TimeWindow = { since: at("2026-11-01T00:00:00.000Z"), until: at("2027-01-01T00:00:00.000Z") };

let seq = 0;
interface OrderOpts {
  status?: OrderStatus;
  sessionId?: string | null;
  prepMin?: number;
  unitPriceSen?: number;
  totalSen?: number;
  paidAt?: string | null;
  readyAt?: string | null;
}

/** A Served order: paidAt = createdAt + 1 min, readyAt = paidAt + prepMin (default 10). */
function order(createdAtIso: string, lines: (string | [string, number])[], opts: OrderOpts = {}): Order {
  const created = at(createdAtIso);
  const unit = opts.unitPriceSen ?? 100;
  const items = lines.map((l) => {
    const [itemId, qty] = typeof l === "string" ? [l, 1] : l;
    return { itemId, participantId: null, qty, unitPriceSen: unit, remarks: "" };
  });
  const subtotal = items.reduce((s, l) => s + l.qty * l.unitPriceSen, 0);
  const paidAt = opts.paidAt !== undefined ? opts.paidAt : iso(created + MIN);
  const readyAt =
    opts.readyAt !== undefined
      ? opts.readyAt
      : paidAt === null
        ? null
        : iso(at(paidAt) + (opts.prepMin ?? 10) * MIN);
  seq++;
  return {
    id: `o-${seq}`,
    tableId: "table-1",
    sessionId: opts.sessionId ?? null,
    status: opts.status ?? "Served",
    promoId: null,
    items,
    subtotalSen: subtotal,
    serviceSen: 0,
    discountSen: 0,
    totalSen: opts.totalSen ?? subtotal,
    createdAt: createdAtIso,
    paidAt,
    cookingAt: null,
    readyAt,
    servedAt: null,
    cancelledAt: null,
  };
}

function mkItem(id: string, over: Partial<Item> = {}): Item {
  return {
    id,
    categoryId: "cat-nasi",
    nameEn: id,
    nameBm: id,
    descEn: "",
    descBm: "",
    priceSen: 100,
    imageUrl: null,
    halal: true,
    spiceLevel: 0,
    allergens: [],
    prepTargetMin: 5,
    available: true,
    archived: false,
    ...over,
  };
}

const win = (w: TimeWindow) => ({ since: iso(w.since), until: iso(w.until) });

describe("insightWindows", () => {
  it("today compares with the same weekday last week up to the same clock time", () => {
    const w = insightWindows({ preset: "today" }, INSIGHTS_NOW)!;
    expect(win(w.current)).toEqual({ since: "2026-12-08T16:00:00.000Z", until: "2026-12-09T11:00:00.000Z" });
    expect(win(w.previous)).toEqual({ since: "2026-12-01T16:00:00.000Z", until: "2026-12-02T11:00:00.000Z" });
    expect(w.compare).toBe("sameWeekdayLastWeek");
    expect(win(w.heatmap)).toEqual({ since: "2026-12-02T16:00:00.000Z", until: "2026-12-09T11:00:00.000Z" });
  });

  it("7d is the last 7 Malaysia days against the 7 before, cut at the same clock time", () => {
    const w = insightWindows({ preset: "7d" }, INSIGHTS_NOW)!;
    expect(win(w.current)).toEqual({ since: "2026-12-02T16:00:00.000Z", until: "2026-12-09T11:00:00.000Z" });
    expect(win(w.previous)).toEqual({ since: "2026-11-25T16:00:00.000Z", until: "2026-12-02T11:00:00.000Z" });
    expect(w.compare).toBe("previousPeriod");
    expect(w.heatmap).toEqual(w.current);
  });

  it("30d covers 30 Malaysia days", () => {
    const w = insightWindows({ preset: "30d" }, INSIGHTS_NOW)!;
    expect(iso(w.current.since)).toBe("2026-11-09T16:00:00.000Z");
    expect(win(w.previous)).toEqual({ since: "2026-10-10T16:00:00.000Z", until: "2026-11-09T11:00:00.000Z" });
  });

  it("custom ranges compare with the period just before", () => {
    const w = insightWindows({ from: "2026-12-01", to: "2026-12-07" }, INSIGHTS_NOW)!;
    expect(win(w.current)).toEqual({ since: "2026-11-30T16:00:00.000Z", until: "2026-12-07T16:00:00.000Z" });
    expect(win(w.previous)).toEqual({ since: "2026-11-23T16:00:00.000Z", until: "2026-11-30T16:00:00.000Z" });
    expect(w.compare).toBe("previousPeriod");
    expect(w.heatmap).toEqual(w.current);
  });

  it("rejects reversed, too long and malformed ranges", () => {
    expect(insightWindows({ from: "2026-12-09", to: "2026-12-01" }, INSIGHTS_NOW)).toBeNull();
    expect(insightWindows({ from: "2025-12-08", to: "2026-12-09" }, INSIGHTS_NOW)).toBeNull(); // 367 days
    expect(insightWindows({ from: "2025-12-09", to: "2026-12-09" }, INSIGHTS_NOW)).not.toBeNull(); // 366 days
    expect(insightWindows({ from: "9 Dec", to: "2026-12-09" }, INSIGHTS_NOW)).toBeNull();
  });

  it("rangeKey names presets and custom ranges", () => {
    expect(rangeKey({ preset: "today" })).toBe("p:today");
    expect(rangeKey({ from: "2026-12-01", to: "2026-12-09" })).toBe("c:2026-12-01:2026-12-09");
  });
});

describe("kpis", () => {
  it("kpis count paid, non-cancelled orders only", () => {
    const orders = [
      order("2026-12-09T03:00:00.000Z", ["a"], { totalSen: 1000 }),
      order("2026-12-09T03:10:00.000Z", ["a"], { totalSen: 2000, status: "Ready" }),
      order("2026-12-09T03:20:00.000Z", ["a"], { totalSen: 5000, status: "Cancelled" }),
      order("2026-12-09T03:30:00.000Z", ["a"], { totalSen: 700, status: "PendingPayment", paidAt: null }),
    ];
    expect(kpis(orders, WIDE)).toMatchObject({ salesSen: 3000, orders: 2 });
  });

  it("only counts orders created inside the window", () => {
    const orders = [order("2026-12-09T03:00:00.000Z", ["a"]), order("2026-12-09T12:00:00.000Z", ["a"])];
    const w = insightWindows({ preset: "today" }, INSIGHTS_NOW)!.current;
    expect(kpis(orders, w).orders).toBe(1);
  });

  it("a bill is a table session, or the order alone without one", () => {
    const orders = [
      order("2026-12-09T03:00:00.000Z", ["a"], { totalSen: 1000, sessionId: "sess-1" }),
      order("2026-12-09T03:10:00.000Z", ["a"], { totalSen: 500, sessionId: "sess-1" }),
      order("2026-12-09T03:20:00.000Z", ["a"], { totalSen: 1500 }),
    ];
    expect(kpis(orders, WIDE)).toMatchObject({ bills: 2, avgBillSen: 1500 });
    expect(kpis([], WIDE)).toEqual({ salesSen: 0, orders: 0, bills: 0, avgPrepSec: null, avgBillSen: null });
  });

  it("avg prep is the mean of paid to ready and null when nothing is ready", () => {
    const orders = [
      order("2026-12-09T03:00:00.000Z", ["a"], { prepMin: 10 }),
      order("2026-12-09T03:10:00.000Z", ["a"], { prepMin: 14 }),
    ];
    expect(kpis(orders, WIDE).avgPrepSec).toBe(720);
    const fresh = [order("2026-12-09T03:00:00.000Z", ["a"], { status: "New", readyAt: null })];
    expect(kpis(fresh, WIDE).avgPrepSec).toBeNull();
  });
});

describe("delta", () => {
  it("gives the change and the percentage, or null with nothing to compare", () => {
    expect(delta(110, 100)).toEqual({ abs: 10, pct: 10 });
    expect(delta(5, 0)).toBeNull();
    expect(delta(null, 3)).toBeNull();
    expect(delta(3, null)).toBeNull();
    expect(delta(90, 100)?.pct).toBe(-10);
  });
});

describe("heatmap", () => {
  it("heatmap buckets by Malaysia weekday and hour, not UTC", () => {
    const orders = [
      order("2026-12-08T16:30:00.000Z", ["a"]),
      order("2026-12-09T04:30:00.000Z", ["a"]),
      order("2026-12-09T04:40:00.000Z", ["a"], { status: "Cancelled" }),
    ];
    const h = heatmap(orders, WIDE);
    expect(h).toHaveLength(7);
    expect(h.every((row) => row.length === 24)).toBe(true);
    expect(h[2][0]).toBe(1);
    expect(h[2][12]).toBe(1);
    expect(h.flat().reduce((s, n) => s + n, 0)).toBe(2);
    expect(mytWeekdayHour(Date.parse("2026-12-06T23:59:00Z"))).toEqual({ weekday: 0, hour: 7 });
  });

  it("heatLevel and heatmapHours", () => {
    expect(heatLevel(0, 9)).toBe(0);
    expect(heatLevel(1, 9)).toBe(1);
    expect(heatLevel(9, 9)).toBe(4);
    expect(heatLevel(5, 9)).toBe(3);
    expect(heatLevel(3, 0)).toBe(0);
    expect(heatmapHours(heatmap([], WIDE))).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
    const h = heatmap([order("2026-12-09T01:10:00.000Z", ["a"]), order("2026-12-09T14:10:00.000Z", ["a"])], WIDE);
    expect(heatmapHours(h)).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]);
  });
});

describe("sellers", () => {
  it("sellers rank by quantity and include zero sellers among the slowest", () => {
    const items = [
      mkItem("A", { priceSen: 1200 }),
      mkItem("B"),
      mkItem("C"),
      mkItem("D", { archived: true }),
      mkItem("E", { archived: true }),
    ];
    const orders = [
      order("2026-12-09T03:00:00.000Z", [["A", 2], "B"], { unitPriceSen: 1200 }),
      order("2026-12-09T03:10:00.000Z", ["A", "B"], { unitPriceSen: 1200 }),
      order("2026-12-09T03:20:00.000Z", ["E"]),
    ];
    const s = sellers(orders, items, WIDE);
    expect(s.best[0]).toEqual({ itemId: "A", qty: 3, salesSen: 3 * 1200 });
    expect(s.slowest[0]).toEqual({ itemId: "C", qty: 0, salesSen: 0 });
    expect(s.byItem.map((r) => r.itemId)).not.toContain("D");
    expect(s.slowest.map((r) => r.itemId)).not.toContain("D");
    expect(s.byItem.map((r) => r.itemId)).toContain("E");
    expect(s.best.map((r) => r.itemId)).toContain("E");
    expect(s.slowest.map((r) => r.itemId)).not.toContain("E");
  });
});

describe("prep per dish", () => {
  const ASAM = "item-asam-pedas-ikan";
  const TEH = "item-teh-tarik";

  it("prep is credited to the pacing dish only, by median", () => {
    const orders = [20, 21, 22, 23, 90].map((m, i) =>
      order(`2026-12-0${i + 1}T04:00:00.000Z`, [ASAM, TEH], { prepMin: m }),
    );
    const rows = prepByDish(orders, seedItems, WIDE);
    expect(rows).toEqual([{ itemId: ASAM, medianSec: 1320, samples: 5, targetSec: 900, tone: "late" }]);
    expect(rows.find((r) => r.itemId === TEH)).toBeUndefined();
    expect(prepByDish(orders.slice(0, 4), seedItems, WIDE)).toEqual([]);
  });

  it("pacingItemId picks the slowest dish, ties to the lower id", () => {
    expect(pacingItemId({ items: order("2026-12-09T03:00:00.000Z", [TEH, ASAM]).items }, seedItems)).toBe(ASAM);
    const tie = [mkItem("z", { prepTargetMin: 9 }), mkItem("m", { prepTargetMin: 9 })];
    expect(pacingItemId({ items: order("2026-12-09T03:00:00.000Z", ["z", "m"]).items }, tie)).toBe("m");
    expect(pacingItemId({ items: [] }, seedItems)).toBeNull();
  });

  it("prepTone", () => {
    expect(prepTone(900, 900)).toBe("ok");
    expect(prepTone(1200, 900)).toBe("warn");
    expect(prepTone(1201, 900)).toBe("late");
  });

  it("median", () => {
    expect(median([1, 3, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("pairs", () => {
  const fixture = (ae: number) => [
    ...Array.from({ length: 10 }, () => order("2026-12-09T03:00:00.000Z", ["A", "B"])),
    ...Array.from({ length: 10 }, () => order("2026-12-09T03:00:00.000Z", ["C", "B"])),
    ...Array.from({ length: 10 }, () => order("2026-12-09T03:00:00.000Z", ["D"])),
    ...Array.from({ length: ae }, () => order("2026-12-09T03:00:00.000Z", ["A", "E"])),
  ];

  it("pairRules apply support, confidence and lift", () => {
    const rules = pairRules(fixture(5), WIDE);
    expect(rules.find((r) => r.itemId === "A" && r.withItemId === "B")).toBeUndefined(); // lift 1.17
    const ae = rules.find((r) => r.itemId === "A" && r.withItemId === "E");
    expect(ae).toBeDefined();
    expect(ae!.together).toBe(5);
    expect(ae!.confidence).toBeCloseTo(1 / 3);
    expect(ae!.lift).toBeCloseTo(7 / 3);
    const four = pairRules(fixture(4), WIDE);
    expect(four.find((r) => r.itemId === "A" && r.withItemId === "E")).toBeUndefined();
  });

  it("counts an item once per order", () => {
    const orders = Array.from({ length: 5 }, () => order("2026-12-09T03:00:00.000Z", [["A", 3], "E"]));
    orders.push(...Array.from({ length: 5 }, () => order("2026-12-09T03:00:00.000Z", ["D"])));
    const ae = pairRules(orders, WIDE).find((r) => r.itemId === "A" && r.withItemId === "E");
    expect(ae).toMatchObject({ together: 5, confidence: 1 });
  });

  it("publicPairs rounds confidence, drops archived items and carries three keys", () => {
    const rules = [
      { itemId: "A", withItemId: "E", together: 5, confidence: 1 / 3, lift: 2.33 },
      { itemId: "A", withItemId: "D", together: 5, confidence: 0.5, lift: 2 },
    ];
    const items = [mkItem("A"), mkItem("E"), mkItem("D", { archived: true })];
    const pub = publicPairs(rules, items);
    expect(pub).toEqual([{ itemId: "A", withItemId: "E", confidence: 0.33 }]);
    expect(Object.keys(pub[0]).sort()).toEqual(["confidence", "itemId", "withItemId"]);
  });

  it("suggestPairs", () => {
    const items = [mkItem("A"), mkItem("B"), mkItem("C"), mkItem("X")];
    const rules = [
      { itemId: "A", withItemId: "B", confidence: 0.9 },
      { itemId: "A", withItemId: "C", confidence: 0.5 },
      { itemId: "X", withItemId: "C", confidence: 0.8 },
    ];
    const ids = (xs: Item[]) => xs.map((i) => i.id);
    expect(ids(suggestPairs(rules, ["A", "X"], items))).toEqual(["B", "C"]);
    expect(ids(suggestPairs(rules, ["A", "X", "B"], items))).toEqual(["C"]);
    const soldOut = items.map((i) => (i.id === "C" ? { ...i, available: false } : i));
    expect(ids(suggestPairs(rules, ["A", "X"], soldOut))).toEqual(["B"]);
    expect(suggestPairs(rules, [], items)).toEqual([]);
  });
});

describe("dailyRows", () => {
  it("gives one row per Malaysia day, zeros included", () => {
    const w = insightWindows({ preset: "7d" }, INSIGHTS_NOW)!.current;
    const rows = dailyRows([order("2026-12-05T04:00:00.000Z", ["a"], { totalSen: 1290 })], w);
    expect(rows).toHaveLength(7);
    expect(rows[0].ymd).toBe("2026-12-03");
    expect(rows[6].ymd).toBe("2026-12-09");
    expect(rows.find((r) => r.ymd === "2026-12-05")).toEqual({
      ymd: "2026-12-05",
      orders: 1,
      salesSen: 1290,
      avgBillSen: 1290,
    });
    expect(rows[0]).toEqual({ ymd: "2026-12-03", orders: 0, salesSen: 0, avgBillSen: null });
  });
});

describe("kitchenStats", () => {
  it("counts orders ready on today's Malaysia day", () => {
    const lateNight = order("2026-12-08T15:49:00.000Z", ["a"], {
      status: "Ready",
      paidAt: "2026-12-08T15:50:00.000Z", // 23:50 MYT yesterday
      readyAt: "2026-12-08T16:05:00.000Z", // 00:05 MYT today
    });
    const yesterday = order("2026-12-08T09:59:00.000Z", ["a"], {
      paidAt: "2026-12-08T10:00:00.000Z",
      readyAt: "2026-12-08T10:20:00.000Z",
    });
    expect(kitchenStats([lateNight, yesterday], INSIGHTS_NOW)).toEqual({ avgPrepSecToday: 900, readyToday: 1 });
    expect(kitchenStats([], INSIGHTS_NOW)).toEqual({ avgPrepSecToday: null, readyToday: 0 });
  });
});

describe("formatting", () => {
  it("formats minutes and seconds, grouped ringgit and the greeting", () => {
    expect(formatMinSec(700)).toBe("11m 40s");
    expect(formatMinSec(59)).toBe("0m 59s");
    expect(formatRMGrouped(128450)).toBe("RM 1,284.50");
    expect(formatRMGrouped(1234567890)).toBe("RM 12,345,678.90");
    expect(formatRMGrouped(-50)).toBe("-RM 0.50");
    expect(greetingKey(INSIGHTS_NOW)).toBe("greetEvening");
    expect(greetingKey(new Date("2026-12-09T01:00:00.000Z"))).toBe("greetMorning");
    expect(greetingKey(new Date("2026-12-09T05:00:00.000Z"))).toBe("greetAfternoon");
  });
});
