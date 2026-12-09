// Insights over the order history: KPIs, the peak-hours heatmap, sellers, prep per dish,
// "often ordered together" pairs and the kitchen's average prep. Pure functions: time
// always comes in as `now`, and every day, weekday and hour is Malaysia time.

import { pacingItemId } from "./kitchen";
import { MYT_OFFSET_MS, mytDayStart, mytRange, mytYmd } from "./myt";
import type { Item, Order } from "./types";

const DAY_MS = 86_400_000;

export const INSIGHTS_MAX_DAYS = 366;
export const PREP_MIN_SAMPLES = 5;
export const PREP_WARN_MARGIN_SEC = 300;
export const PAIR_MIN_TOGETHER = 5;
export const PAIR_MIN_CONFIDENCE = 0.2;
export const PAIR_MIN_LIFT = 1.2;

const TOP_SELLERS = 5;
const DASHBOARD_PAIRS = 6;

// ---------------------------------------------------------------------------
// Ranges and windows

export type RangePreset = "today" | "7d" | "30d";
/** A preset, or Malaysia days `from`–`to` as "YYYY-MM-DD", `to` included. */
export type InsightsRange = { preset: RangePreset } | { from: string; to: string };
/** UTC ms; `until` is exclusive. */
export interface TimeWindow {
  since: number;
  until: number;
}
export type CompareKind = "sameWeekdayLastWeek" | "previousPeriod";
export interface InsightWindows {
  current: TimeWindow;
  previous: TimeWindow;
  heatmap: TimeWindow;
  compare: CompareKind;
}

/**
 * The windows a range covers, and what it is compared with:
 * - today: midnight to now, against the same weekday last week up to the same clock time
 *   (the heatmap shows the last 7 days, since one day says nothing in a week grid);
 * - 7d / 30d: the last N Malaysia days up to now, against the N days before, cut at the same clock time;
 * - custom: from–to, against the period of the same length just before it.
 * Null for a bad date, from after to, or more than 366 days.
 */
export function insightWindows(range: InsightsRange, now: Date): InsightWindows | null {
  const nowMs = now.getTime();
  if ("preset" in range) {
    const today = mytDayStart(nowMs);
    if (range.preset === "today") {
      const week = 7 * DAY_MS;
      return {
        current: { since: today, until: nowMs },
        previous: { since: today - week, until: nowMs - week },
        heatmap: { since: today - 6 * DAY_MS, until: nowMs },
        compare: "sameWeekdayLastWeek",
      };
    }
    const days = range.preset === "7d" ? 7 : 30;
    const span = days * DAY_MS;
    const current = { since: today - (days - 1) * DAY_MS, until: nowMs };
    return {
      current,
      previous: { since: current.since - span, until: nowMs - span },
      heatmap: current,
      compare: "previousPeriod",
    };
  }
  const r = mytRange(range.from, range.to);
  if (r === null) return null;
  const current = { since: Date.parse(r.since), until: Date.parse(r.until) };
  const span = current.until - current.since;
  return {
    current,
    previous: { since: current.since - span, until: current.since },
    heatmap: current,
    compare: "previousPeriod",
  };
}

/** A stable cache key: "p:today", "c:2026-12-01:2026-12-09". */
export function rangeKey(range: InsightsRange): string {
  return "preset" in range ? `p:${range.preset}` : `c:${range.from}:${range.to}`;
}

/** A sale: paid, and not cancelled (a cancelled paid order is a refund). */
export function isCountedOrder(o: Pick<Order, "paidAt" | "status">): boolean {
  return o.paidAt !== null && o.status !== "Cancelled" && o.status !== "PendingPayment";
}

/** Counted orders with createdAt in the window. */
function countedIn(orders: Order[], w: TimeWindow): Order[] {
  return orders.filter((o) => {
    if (!isCountedOrder(o)) return false;
    const t = Date.parse(o.createdAt);
    return t >= w.since && t < w.until;
  });
}

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// ---------------------------------------------------------------------------
// KPIs

export interface KpiSet {
  salesSen: number;
  orders: number;
  bills: number;
  avgPrepSec: number | null;
  avgBillSen: number | null;
}

function prepSecOf(o: Pick<Order, "paidAt" | "readyAt">): number | null {
  if (o.paidAt === null || o.readyAt === null) return null;
  return (Date.parse(o.readyAt) - Date.parse(o.paidAt)) / 1000;
}

/** KPIs of orders already filtered to the counted ones in a window. */
function kpisOf(counted: Order[]): KpiSet {
  let salesSen = 0;
  let prepSum = 0;
  let prepN = 0;
  const sessions = new Set<string>();
  let loose = 0;
  for (const o of counted) {
    salesSen += o.totalSen;
    const prep = prepSecOf(o);
    if (prep !== null) {
      prepSum += prep;
      prepN++;
    }
    if (o.sessionId === null) loose++;
    else sessions.add(o.sessionId);
  }
  const bills = sessions.size + loose;
  return {
    salesSen,
    orders: counted.length,
    bills,
    avgPrepSec: prepN === 0 ? null : Math.round(prepSum / prepN),
    avgBillSen: bills === 0 ? null : Math.round(salesSen / bills),
  };
}

/** Sales, orders, bills (table visits), mean paid→ready and the average bill, over counted orders in w. */
export function kpis(orders: Order[], w: TimeWindow): KpiSet {
  return kpisOf(countedIn(orders, w));
}

export interface Delta {
  abs: number;
  pct: number | null;
}

/** cur − prev and its percentage of prev. Null when either is null or prev is 0 ("No earlier data"). */
export function delta(cur: number | null, prev: number | null): Delta | null {
  if (cur === null || prev === null || prev === 0) return null;
  const abs = cur - prev;
  return { abs, pct: (abs / prev) * 100 };
}

// ---------------------------------------------------------------------------
// Heatmap

/** [7 weekdays, Mon..Sun][24 hours], Malaysia time. */
export type Heatmap = number[][];

/** Malaysia weekday (Mon = 0 … Sun = 6) and hour of t, whatever the device's zone. */
export function mytWeekdayHour(t: number): { weekday: number; hour: number } {
  const d = new Date(t + MYT_OFFSET_MS);
  return { weekday: (d.getUTCDay() + 6) % 7, hour: d.getUTCHours() };
}

/** Counted orders by Malaysia weekday and hour of createdAt. */
export function heatmap(orders: Order[], w: TimeWindow): Heatmap {
  const h: Heatmap = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  for (const o of countedIn(orders, w)) {
    const { weekday, hour } = mytWeekdayHour(Date.parse(o.createdAt));
    h[weekday][hour]++;
  }
  return h;
}

/** 0 for none, otherwise ceil(4 × count / max), 1–4. */
export function heatLevel(count: number, max: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((4 * count) / max))) as 1 | 2 | 3 | 4;
}

/** The hours from the earliest to the latest with any order; 10–21 when there are none. */
export function heatmapHours(h: Heatmap): number[] {
  let lo = 24;
  let hi = -1;
  for (const row of h)
    row.forEach((n, hour) => {
      if (n > 0) {
        lo = Math.min(lo, hour);
        hi = Math.max(hi, hour);
      }
    });
  if (hi < 0) [lo, hi] = [10, 21];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
}

// ---------------------------------------------------------------------------
// Sellers

export interface SellerRow {
  itemId: string;
  qty: number;
  salesSen: number;
}

/**
 * byItem: every listed item plus any archived item that sold, by qty descending then id.
 * best: the top 5 that sold. slowest: the 5 lowest-qty listed items, zero sellers included.
 */
export function sellers(
  orders: Order[],
  items: Item[],
  w: TimeWindow,
): { byItem: SellerRow[]; best: SellerRow[]; slowest: SellerRow[] } {
  const rows = new Map<string, SellerRow>();
  for (const item of items) if (!item.archived) rows.set(item.id, { itemId: item.id, qty: 0, salesSen: 0 });
  const known = new Map(items.map((i) => [i.id, i]));
  for (const o of countedIn(orders, w)) {
    for (const line of o.items) {
      if (!known.has(line.itemId)) continue;
      let row = rows.get(line.itemId);
      if (!row) {
        row = { itemId: line.itemId, qty: 0, salesSen: 0 };
        rows.set(line.itemId, row);
      }
      row.qty += line.qty;
      row.salesSen += line.qty * line.unitPriceSen;
    }
  }
  const byItem = [...rows.values()].sort((a, b) => b.qty - a.qty || byId(a.itemId, b.itemId));
  const best = byItem.filter((r) => r.qty > 0).slice(0, TOP_SELLERS);
  const slowest = byItem
    .filter((r) => !known.get(r.itemId)?.archived)
    .sort((a, b) => a.qty - b.qty || byId(a.itemId, b.itemId))
    .slice(0, TOP_SELLERS);
  return { byItem, best, slowest };
}

// ---------------------------------------------------------------------------
// Prep per dish

export type PrepTone = "ok" | "warn" | "late";
export interface PrepRow {
  itemId: string;
  medianSec: number;
  samples: number;
  targetSec: number;
  tone: PrepTone;
}

/** ok up to the target, warn up to 5 minutes over, late beyond. */
export function prepTone(medianSec: number, targetSec: number): PrepTone {
  if (medianSec <= targetSec) return "ok";
  if (medianSec <= targetSec + PREP_WARN_MARGIN_SEC) return "warn";
  return "late";
}

/** The middle value; the mean of the middle two for an even length; null when empty. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Median paid→ready per dish, each order credited to its pacing dish only.
 * Dishes with fewer than 5 samples are left out. Sorted by median − target, descending.
 */
export function prepByDish(orders: Order[], items: Item[], w: TimeWindow): PrepRow[] {
  const samples = new Map<string, number[]>();
  for (const o of countedIn(orders, w)) {
    const prep = prepSecOf(o);
    if (prep === null) continue;
    const pacing = pacingItemId(o, items);
    if (pacing === null) continue;
    const list = samples.get(pacing);
    if (list) list.push(prep);
    else samples.set(pacing, [prep]);
  }
  const itemById = new Map(items.map((i) => [i.id, i]));
  const rows: PrepRow[] = [];
  for (const [itemId, values] of samples) {
    if (values.length < PREP_MIN_SAMPLES) continue;
    const medianSec = Math.round(median(values)!);
    const targetSec = itemById.get(itemId)!.prepTargetMin * 60;
    rows.push({ itemId, medianSec, samples: values.length, targetSec, tone: prepTone(medianSec, targetSec) });
  }
  return rows.sort(
    (a, b) => b.medianSec - b.targetSec - (a.medianSec - a.targetSec) || byId(a.itemId, b.itemId),
  );
}

// ---------------------------------------------------------------------------
// Pairs

export interface PairRule {
  itemId: string;
  withItemId: string;
  together: number;
  confidence: number;
  lift: number;
}

/**
 * Directed rules A→B over counted orders in w, each item counted once per order:
 * confidence = together / orders(A), lift = confidence / (orders(B) / orders).
 * Kept when together ≥ 5, confidence ≥ 0.2 and lift ≥ 1.2 (compared in integers, no float edge).
 * Sorted by confidence descending, then ids.
 */
export function pairRules(orders: Order[], w: TimeWindow): PairRule[] {
  const counted = countedIn(orders, w);
  const n = counted.length;
  const single = new Map<string, number>();
  const together = new Map<string, Map<string, number>>();
  for (const o of counted) {
    const ids = [...new Set(o.items.map((l) => l.itemId))];
    for (const a of ids) {
      single.set(a, (single.get(a) ?? 0) + 1);
      let row = together.get(a);
      if (!row) {
        row = new Map();
        together.set(a, row);
      }
      for (const b of ids) if (b !== a) row.set(b, (row.get(b) ?? 0) + 1);
    }
  }
  const rules: PairRule[] = [];
  for (const [a, row] of together) {
    const na = single.get(a)!;
    for (const [b, t] of row) {
      const nb = single.get(b)!;
      if (t < PAIR_MIN_TOGETHER) continue;
      if (t * 5 < na) continue; // confidence ≥ 0.2
      if (t * n * 5 < 6 * na * nb) continue; // lift ≥ 1.2
      rules.push({ itemId: a, withItemId: b, together: t, confidence: t / na, lift: (t * n) / (na * nb) });
    }
  }
  return rules.sort(
    (x, y) => y.confidence - x.confidence || byId(x.itemId, y.itemId) || byId(x.withItemId, y.withItemId),
  );
}

export interface PairRow {
  itemId: string;
  withItemId: string;
  confidence: number;
}

/** One row per unordered pair, in its stronger direction, by confidence; the first `limit`. */
export function topPairs(rules: PairRule[], limit: number): PairRow[] {
  const seen = new Set<string>();
  const rows: PairRow[] = [];
  // Rules are sorted strongest first, so the first direction met is the stronger one.
  const sorted = [...rules].sort(
    (x, y) => y.confidence - x.confidence || byId(x.itemId, y.itemId) || byId(x.withItemId, y.withItemId),
  );
  for (const r of sorted) {
    const key = r.itemId < r.withItemId ? `${r.itemId}\n${r.withItemId}` : `${r.withItemId}\n${r.itemId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ itemId: r.itemId, withItemId: r.withItemId, confidence: r.confidence });
    if (rows.length >= limit) break;
  }
  return rows;
}

/** What GET /api/pairs may carry: item ids and a 2 dp confidence, never counts or order data. */
export interface PublicPair {
  itemId: string;
  withItemId: string;
  confidence: number;
}

/** Strips rules to public pairs, leaving out archived or unknown items on either side. */
export function publicPairs(rules: PairRule[], items: Item[]): PublicPair[] {
  const listed = new Set(items.filter((i) => !i.archived).map((i) => i.id));
  return rules
    .filter((r) => listed.has(r.itemId) && listed.has(r.withItemId))
    .map((r) => ({ itemId: r.itemId, withItemId: r.withItemId, confidence: Math.round(r.confidence * 100) / 100 }));
}

/** Up to `limit` items often ordered with the cart: not in it, listed and available, best confidence first. */
export function suggestPairs(rules: PublicPair[], cartItemIds: string[], items: Item[], limit = 2): Item[] {
  const cart = new Set(cartItemIds);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const score = new Map<string, number>();
  for (const r of rules) {
    if (!cart.has(r.itemId) || cart.has(r.withItemId)) continue;
    const item = itemById.get(r.withItemId);
    if (!item || item.archived || !item.available) continue;
    score.set(item.id, Math.max(score.get(item.id) ?? 0, r.confidence));
  }
  return [...score.entries()]
    .sort((a, b) => b[1] - a[1] || byId(a[0], b[0]))
    .slice(0, limit)
    .map(([id]) => itemById.get(id)!);
}

// ---------------------------------------------------------------------------
// Daily rows and the whole set

export interface DayRow {
  ymd: string;
  orders: number;
  salesSen: number;
  avgBillSen: number | null;
}

/** One row per Malaysia day in w, oldest first, days with no orders included. */
export function dailyRows(orders: Order[], w: TimeWindow): DayRow[] {
  const byDay = new Map<number, Order[]>();
  for (const o of countedIn(orders, w)) {
    const day = mytDayStart(Date.parse(o.createdAt));
    const list = byDay.get(day);
    if (list) list.push(o);
    else byDay.set(day, [o]);
  }
  const rows: DayRow[] = [];
  for (let day = mytDayStart(w.since); day < w.until; day += DAY_MS) {
    const k = kpisOf(byDay.get(day) ?? []);
    rows.push({ ymd: mytYmd(day), orders: k.orders, salesSen: k.salesSen, avgBillSen: k.avgBillSen });
  }
  return rows;
}

export interface Insights {
  range: InsightsRange;
  compare: CompareKind;
  current: { since: string; until: string };
  previous: { since: string; until: string };
  heatmapWindow: { since: string; until: string };
  kpis: KpiSet;
  previousKpis: KpiSet;
  heatmap: Heatmap;
  sellers: { byItem: SellerRow[]; best: SellerRow[]; slowest: SellerRow[] };
  prep: PrepRow[];
  /** Top 6. */
  pairs: PairRow[];
  daily: DayRow[];
}

const isoWindow = (w: TimeWindow) => ({ since: new Date(w.since).toISOString(), until: new Date(w.until).toISOString() });

/** Everything the dashboard and reports show. `orders` may hold more than the windows. Null for a bad range. */
export function computeInsights(orders: Order[], items: Item[], range: InsightsRange, now: Date): Insights | null {
  const w = insightWindows(range, now);
  if (w === null) return null;
  const current = countedIn(orders, w.current);
  return {
    range,
    compare: w.compare,
    current: isoWindow(w.current),
    previous: isoWindow(w.previous),
    heatmapWindow: isoWindow(w.heatmap),
    kpis: kpisOf(current),
    previousKpis: kpis(orders, w.previous),
    heatmap: heatmap(w.heatmap === w.current ? current : orders, w.heatmap),
    sellers: sellers(current, items, w.current),
    prep: prepByDish(current, items, w.current),
    pairs: topPairs(pairRules(current, w.current), DASHBOARD_PAIRS),
    daily: dailyRows(current, w.current),
  };
}

// ---------------------------------------------------------------------------
// Kitchen and formatting

export interface KitchenStats {
  avgPrepSecToday: number | null;
  readyToday: number;
}

/** Mean paid→ready over counted orders whose readyAt falls on today's Malaysia day. */
export function kitchenStats(orders: Order[], now: Date): KitchenStats {
  const start = mytDayStart(now.getTime());
  const end = start + DAY_MS;
  let sum = 0;
  let n = 0;
  for (const o of orders) {
    if (!isCountedOrder(o) || o.readyAt === null) continue;
    const ready = Date.parse(o.readyAt);
    if (ready < start || ready >= end) continue;
    const prep = prepSecOf(o);
    if (prep === null) continue;
    sum += prep;
    n++;
  }
  return { avgPrepSecToday: n === 0 ? null : Math.round(sum / n), readyToday: n };
}

/** 700 -> "11m 40s", 59 -> "0m 59s". */
export function formatMinSec(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** The dashboard greeting for the Malaysia hour: before noon, before 6 PM, else evening. */
export function greetingKey(now: Date): "greetMorning" | "greetAfternoon" | "greetEvening" {
  const { hour } = mytWeekdayHour(now.getTime());
  if (hour < 12) return "greetMorning";
  if (hour < 18) return "greetAfternoon";
  return "greetEvening";
}
