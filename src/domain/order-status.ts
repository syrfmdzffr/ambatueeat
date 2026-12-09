import type { OrderStatus } from "./types";

const ALLOWED: Record<OrderStatus, readonly OrderStatus[]> = {
  PendingPayment: ["New", "Cancelled"],
  New: ["Cooking", "Cancelled"],
  Cooking: ["Ready"],
  Ready: ["Served"],
  Served: [],
  Cancelled: [],
};

/** Orders that still hold their table: not yet Served or Cancelled. */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = ["PendingPayment", "New", "Cooking", "Ready"];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED[from].includes(to);
}

const KITCHEN_NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  New: "Cooking",
  Cooking: "Ready",
  Ready: "Served",
};

/** The next status for the kitchen board's action button, or null when there is none. */
export function nextKitchenStatus(s: OrderStatus): OrderStatus | null {
  return KITCHEN_NEXT[s] ?? null;
}

/** 41 -> "A-041", 1203 -> "A-1203". */
export function formatOrderId(seq: number): string {
  return `A-${String(seq).padStart(3, "0")}`;
}
