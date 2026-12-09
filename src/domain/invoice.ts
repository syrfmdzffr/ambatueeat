// Invoice maths: lines, payments and refunds for one order, and a promotion's state.
import type { BillShare, Item, Lang, Order, Participant, Promotion } from "./types";

export interface InvoiceLine {
  itemId: string;
  name: string;
  qty: number;
  unitPriceSen: number;
  lineSen: number;
  remarks: string;
  addedBy: string | null;
}

/** One line per order item, in order. Unknown items show their id; unknown diners show null. */
export function invoiceLines(order: Order, items: Item[], participants: Participant[], lang: Lang): InvoiceLine[] {
  const itemsById = new Map(items.map((i) => [i.id, i]));
  const names = new Map(participants.map((p) => [p.id, p.displayName]));
  return order.items.map((line) => {
    const item = itemsById.get(line.itemId);
    return {
      itemId: line.itemId,
      name: item ? (lang === "bm" ? item.nameBm : item.nameEn) : line.itemId,
      qty: line.qty,
      unitPriceSen: line.unitPriceSen,
      lineSen: line.qty * line.unitPriceSen,
      remarks: line.remarks,
      addedBy: line.participantId ? (names.get(line.participantId) ?? null) : null,
    };
  });
}

export interface InvoicePayment {
  shareId: string;
  name: string;
  amountSen: number;
  paidAt: string | null;
}

/** One row per bill share, in split order. An unknown diner gets `fallbackName`. */
export function invoicePayments(
  shares: BillShare[],
  participants: Participant[],
  fallbackName: string,
): InvoicePayment[] {
  const names = new Map(participants.map((p) => [p.id, p.displayName]));
  return shares.map((s) => ({
    shareId: s.id,
    name: names.get(s.participantId) ?? fallbackName,
    amountSen: s.amountSen,
    paidAt: s.paidAt,
  }));
}

/**
 * Money to give back: 0 unless the order is Cancelled. Then the paid shares above 0 sen,
 * or, with no shares, the whole total when the order was paid.
 */
export function refundDueSen(order: Pick<Order, "status" | "paidAt" | "totalSen">, shares: BillShare[]): number {
  if (order.status !== "Cancelled") return 0;
  if (shares.length === 0) return order.paidAt ? order.totalSen : 0;
  return shares.reduce((sum, s) => (s.paidAt && s.amountSen > 0 ? sum + s.amountSen : sum), 0);
}

export type PromoState = "active" | "scheduled" | "expired" | "off";

/** `off` when switched off; otherwise where `now` falls against [validFrom, validTo]. */
export function promoState(p: Promotion, now: Date): PromoState {
  if (!p.active) return "off";
  const t = now.getTime();
  if (t < Date.parse(p.validFrom)) return "scheduled";
  if (t > Date.parse(p.validTo)) return "expired";
  return "active";
}
