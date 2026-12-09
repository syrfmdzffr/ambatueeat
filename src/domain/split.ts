import type { Order, Participant, SplitMethod } from "./types";

export interface ShareAmount {
  participantId: string;
  amountSen: number;
}

/** Thrown when a bill cannot be split: no participants, or a payer who is not at the table. */
export class SplitError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "SplitError";
  }
}

/**
 * Splits an order's total into shares, in the order of `participants`.
 * Integer sen only: the amounts always sum to exactly `order.totalSen`.
 */
export function splitBill(
  order: Pick<Order, "items" | "totalSen">,
  method: SplitMethod,
  participants: Participant[],
  payerId?: string,
): ShareAmount[] {
  if (participants.length === 0) throw new SplitError("no participants to split between");
  const total = order.totalSen;

  if (method === "onePays") {
    if (!participants.some((p) => p.id === payerId)) {
      throw new SplitError("the payer is not among the participants");
    }
    return [{ participantId: payerId as string, amountSen: total }];
  }

  if (method === "equal") return splitEqual(total, participants);

  // byItem: weight = n × own subtotal + unassigned subtotal, so unassigned
  // items spread evenly while every weight stays an integer.
  const n = participants.length;
  const ids = new Set(participants.map((p) => p.id));
  const own = new Map<string, number>();
  let unassigned = 0;
  for (const item of order.items) {
    const line = item.qty * item.unitPriceSen;
    if (item.participantId !== null && ids.has(item.participantId)) {
      own.set(item.participantId, (own.get(item.participantId) ?? 0) + line);
    } else {
      unassigned += line;
    }
  }
  const weighted = participants
    .map((p) => ({ participantId: p.id, weight: n * (own.get(p.id) ?? 0) + unassigned }))
    .filter((w) => w.weight > 0);
  if (weighted.length === 0) return splitEqual(total, participants);

  const totalWeight = weighted.reduce((s, w) => s + w.weight, 0);
  const shares = weighted.map((w, index) => {
    const product = total * w.weight;
    return {
      participantId: w.participantId,
      amountSen: Math.floor(product / totalWeight),
      remainder: product % totalWeight,
      index,
    };
  });
  let leftover = total - shares.reduce((s, x) => s + x.amountSen, 0);
  const byFraction = [...shares].sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const share of byFraction) {
    if (leftover <= 0) break;
    share.amountSen += 1;
    leftover -= 1;
  }
  return shares.map(({ participantId, amountSen }) => ({ participantId, amountSen }));
}

function splitEqual(total: number, participants: Participant[]): ShareAmount[] {
  const n = participants.length;
  const base = Math.floor(total / n);
  const extra = total % n;
  return participants.map((p, i) => ({ participantId: p.id, amountSen: base + (i < extra ? 1 : 0) }));
}
