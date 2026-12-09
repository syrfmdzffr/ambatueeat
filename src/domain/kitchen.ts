// Kitchen board rules: timers, columns, the Malaysia-day filter, ticket lines
// and new-arrival detection. Pure functions; time always comes in as `now`.

import { mytDayStart } from "./myt";
import type { Item, Lang, Order } from "./types";

export type KitchenColumn = "New" | "Cooking" | "Ready";
export const KITCHEN_COLUMNS: readonly KitchenColumn[] = ["New", "Cooking", "Ready"];

export type TimerTone = "ok" | "warn" | "late";

export interface KitchenTimer {
  /** New/Cooking: now − paidAt. Ready: now − readyAt (the wait). Clamped ≥ 0, floored. */
  elapsedSec: number;
  /** Slowest known dish × 60; 0 when none is known. */
  targetSec: number;
  /** New/Cooking: from elapsedSec. Ready: from cookedInSec. */
  tone: TimerTone;
  /** Ready only: readyAt − paidAt. */
  cookedInSec: number | null;
}

/** The order's prep target in seconds: its slowest known dish (dishes cook in parallel). */
export function prepTargetSec(order: Pick<Order, "items">, items: Item[]): number {
  const byId = new Map(items.map((i) => [i.id, i]));
  let slowest = 0;
  for (const line of order.items) {
    const item = byId.get(line.itemId);
    if (item && item.prepTargetMin > slowest) slowest = item.prepTargetMin;
  }
  return slowest * 60;
}

/**
 * The order's pacing dish: the line with the highest prepTargetMin (ties go to the lower item id).
 * The order is ready when this dish is, so prep time is credited to it alone. Null with no known dish.
 */
export function pacingItemId(order: Pick<Order, "items">, items: Item[]): string | null {
  const byId = new Map(items.map((i) => [i.id, i]));
  let best: Item | null = null;
  for (const line of order.items) {
    const item = byId.get(line.itemId);
    if (!item) continue;
    if (
      best === null ||
      item.prepTargetMin > best.prepTargetMin ||
      (item.prepTargetMin === best.prepTargetMin && item.id < best.id)
    )
      best = item;
  }
  return best?.id ?? null;
}

/** ok below 75% of the target, warn from 75% up to the target, late past it. */
export function timerTone(elapsedSec: number, targetSec: number): TimerTone {
  if (targetSec <= 0) return "ok";
  if (elapsedSec > targetSec) return "late";
  if (elapsedSec * 4 >= targetSec * 3) return "warn";
  return "ok";
}

function secondsBetween(from: string, to: number): number {
  return Math.max(0, Math.floor((to - Date.parse(from)) / 1000));
}

export function kitchenTimer(order: Order, items: Item[], now: Date): KitchenTimer {
  const targetSec = prepTargetSec(order, items);
  if (order.paidAt === null) return { elapsedSec: 0, targetSec, tone: "ok", cookedInSec: null };
  const nowMs = now.getTime();
  if (order.status === "Ready" && order.readyAt !== null) {
    const cookedInSec = secondsBetween(order.paidAt, Date.parse(order.readyAt));
    return {
      elapsedSec: secondsBetween(order.readyAt, nowMs),
      targetSec,
      tone: timerTone(cookedInSec, targetSec),
      cookedInSec,
    };
  }
  const elapsedSec = secondsBetween(order.paidAt, nowMs);
  return { elapsedSec, targetSec, tone: timerTone(elapsedSec, targetSec), cookedInSec: null };
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "m:ss" under an hour ("0:58", "13:20"), otherwise "Hh MMm" ("1h 05m"). */
export function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  if (s < 3600) return `${Math.floor(s / 60)}:${pad2(s % 60)}`;
  return `${Math.floor(s / 3600)}h ${pad2(Math.floor((s % 3600) / 60))}m`;
}

export type KitchenFilter = "today" | "all";

/** Paid since midnight in Kuala Lumpur, on the day containing `now`. */
export function isPaidToday(order: Pick<Order, "paidAt">, now: Date): boolean {
  if (order.paidAt === null) return false;
  return Date.parse(order.paidAt) >= mytDayStart(now.getTime());
}

const seqOf = (id: string) => Number(id.slice(2));

function byPaidThenSeq(a: Order, b: Order): number {
  const pa = a.paidAt === null ? Infinity : Date.parse(a.paidAt);
  const pb = b.paidAt === null ? Infinity : Date.parse(b.paidAt);
  if (pa !== pb) return pa < pb ? -1 : 1;
  return seqOf(a.id) - seqOf(b.id);
}

/** Splits orders into the board's columns, each oldest paidAt first, ties by sequence. */
export function kitchenColumns(
  orders: Order[],
  filter: KitchenFilter,
  now: Date,
): Record<KitchenColumn, Order[]> {
  const columns: Record<KitchenColumn, Order[]> = { New: [], Cooking: [], Ready: [] };
  for (const o of orders) {
    if (!(KITCHEN_COLUMNS as readonly string[]).includes(o.status)) continue;
    if (filter === "today" && !isPaidToday(o, now)) continue;
    columns[o.status as KitchenColumn].push(o);
  }
  for (const c of KITCHEN_COLUMNS) columns[c].sort(byPaidThenSeq);
  return columns;
}

export interface KitchenNote {
  qty: number;
  remarks: string;
}

export interface KitchenLine {
  itemId: string;
  name: string;
  qty: number;
  notes: KitchenNote[];
}

/** One line per dish, quantities summed, identical remarks merged with their quantity. */
export function kitchenLines(order: Pick<Order, "items">, items: Item[], lang: Lang): KitchenLine[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines = new Map<string, KitchenLine>();
  for (const oi of order.items) {
    let kl = lines.get(oi.itemId);
    if (!kl) {
      const item = byId.get(oi.itemId);
      const name = item ? (lang === "bm" ? item.nameBm : item.nameEn) : oi.itemId;
      kl = { itemId: oi.itemId, name, qty: 0, notes: [] };
      lines.set(oi.itemId, kl);
    }
    kl.qty += oi.qty;
    const remarks = oi.remarks.trim();
    if (remarks === "") continue;
    const note = kl.notes.find((n) => n.remarks === remarks);
    if (note) note.qty += oi.qty;
    else kl.notes.push({ qty: oi.qty, remarks });
  }
  return [...lines.values()];
}

/** Orders that newly reached New since `known` was taken. `null` (first load) gives none. */
export function newArrivals(known: ReadonlySet<string> | null, orders: Order[]): Order[] {
  if (known === null) return [];
  return orders.filter((o) => o.status === "New" && !known.has(o.id));
}
