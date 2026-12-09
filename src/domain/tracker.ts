import type { Item, Lang, Order, OrderStatus } from "./types";

export type TrackerStepKey = "paid" | "received" | "cooking" | "ready" | "served";

export interface TrackerStep {
  key: TrackerStepKey;
  at: string | null;
  state: "done" | "now" | "next";
}

/** Which step is current for each status that shows a tracker. */
const CURRENT_STEP: Partial<Record<OrderStatus, number>> = {
  New: 1,
  Cooking: 2,
  Ready: 3,
  Served: 5, // past the last step: every step is done
};

/** The diner's tracker steps. `[]` for PendingPayment and Cancelled orders. */
export function trackerSteps(order: Order): TrackerStep[] {
  const current = CURRENT_STEP[order.status];
  if (current === undefined) return [];
  const steps: [TrackerStepKey, string | null][] = [
    ["paid", order.paidAt],
    ["received", order.paidAt], // the kitchen gets the order when it is paid
    ["cooking", order.cookingAt],
    ["ready", order.readyAt],
    ["served", order.servedAt],
  ];
  return steps.map(([key, at], i) => ({
    key,
    at,
    state: i < current ? "done" : i === current ? "now" : "next",
  }));
}

/**
 * When the order should be ready: `readyAt` once set, otherwise
 * `(cookingAt ?? paidAt)` plus the slowest dish's prep time. Dishes cook in
 * parallel. `null` while unpaid. Item ids not in `items` are ignored.
 */
export function estimateReadyAt(order: Order, items: Item[]): string | null {
  if (order.readyAt) return order.readyAt;
  const start = order.cookingAt ?? order.paidAt;
  if (!start) return null;
  const prepById = new Map(items.map((i) => [i.id, i.prepTargetMin]));
  let slowestMin = 0;
  for (const line of order.items) {
    const prep = prepById.get(line.itemId);
    if (prep !== undefined && prep > slowestMin) slowestMin = prep;
  }
  return new Date(Date.parse(start) + slowestMin * 60_000).toISOString();
}

/** A time of day in Malaysia time, e.g. "7:42 PM" or "7:42 PTG". */
export function formatClock(iso: string, lang: Lang): string {
  const fmt = new Intl.DateTimeFormat(lang === "bm" ? "ms-MY" : "en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "numeric",
    minute: "2-digit",
  });
  // en-MY prints "pm" in some ICU versions; show it as "PM" everywhere.
  return fmt
    .formatToParts(new Date(iso))
    .map((p) => (p.type === "dayPeriod" ? p.value.toUpperCase() : p.value))
    .join("");
}
