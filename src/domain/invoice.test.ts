import { describe, expect, it } from "vitest";
import { invoiceLines, invoicePayments, promoState, refundDueSen } from "./invoice";
import type { BillShare, Item, Order, Participant, Promotion } from "./types";

const items: Item[] = [
  {
    id: "item-nasi-lemak",
    categoryId: "cat-rice",
    nameEn: "Nasi Lemak",
    nameBm: "Nasi Lemak Ayam",
    descEn: "",
    descBm: "",
    priceSen: 1290,
    imageUrl: null,
    halal: true,
    spiceLevel: 1,
    allergens: [],
    prepTargetMin: 10,
    available: true,
    archived: false,
  },
  {
    id: "item-teh-tarik",
    categoryId: "cat-drinks",
    nameEn: "Pulled tea",
    nameBm: "Teh Tarik",
    descEn: "",
    descBm: "",
    priceSen: 350,
    imageUrl: null,
    halal: true,
    spiceLevel: 0,
    allergens: ["dairy"],
    prepTargetMin: 3,
    available: true,
    archived: false,
  },
];

const participants: Participant[] = [
  { id: "p-aina", sessionId: "s-1", displayName: "Aina" },
  { id: "p-nabil", sessionId: "s-1", displayName: "Nabil" },
];

const order: Order = {
  id: "A-041",
  tableId: "table-1",
  sessionId: "s-1",
  status: "Served",
  promoId: null,
  items: [
    { itemId: "item-nasi-lemak", participantId: "p-aina", qty: 2, unitPriceSen: 1290, remarks: "Kurang pedas" },
    { itemId: "item-teh-tarik", participantId: "p-nabil", qty: 1, unitPriceSen: 350, remarks: "" },
    { itemId: "item-teh-tarik", participantId: null, qty: 1, unitPriceSen: 350, remarks: "" },
    { itemId: "item-gone", participantId: "p-unknown", qty: 3, unitPriceSen: 100, remarks: "" },
  ],
  subtotalSen: 3380,
  serviceSen: 169,
  discountSen: 0,
  totalSen: 3549,
  createdAt: "2026-12-09T10:00:00.000Z",
  paidAt: "2026-12-09T10:01:00.000Z",
  cookingAt: null,
  readyAt: null,
  servedAt: null,
  cancelledAt: null,
};

function share(id: string, participantId: string, amountSen: number, paid: boolean): BillShare {
  return {
    id,
    orderId: order.id,
    participantId,
    amountSen,
    method: "byItem",
    paidAt: paid ? "2026-12-09T10:05:00.000Z" : null,
  };
}

describe("invoiceLines", () => {
  it("names dishes and who added them", () => {
    const lines = invoiceLines(order, items, participants, "en");
    expect(lines).toEqual([
      {
        itemId: "item-nasi-lemak",
        name: "Nasi Lemak",
        qty: 2,
        unitPriceSen: 1290,
        lineSen: 2580,
        remarks: "Kurang pedas",
        addedBy: "Aina",
      },
      { itemId: "item-teh-tarik", name: "Pulled tea", qty: 1, unitPriceSen: 350, lineSen: 350, remarks: "", addedBy: "Nabil" },
      { itemId: "item-teh-tarik", name: "Pulled tea", qty: 1, unitPriceSen: 350, lineSen: 350, remarks: "", addedBy: null },
      { itemId: "item-gone", name: "item-gone", qty: 3, unitPriceSen: 100, lineSen: 300, remarks: "", addedBy: null },
    ]);
    expect(invoiceLines(order, items, participants, "bm").map((l) => l.name)).toEqual([
      "Nasi Lemak Ayam",
      "Teh Tarik",
      "Teh Tarik",
      "item-gone",
    ]);
  });
});

describe("invoicePayments", () => {
  it("keeps split order and names", () => {
    const shares = [share("bs-2", "p-nabil", 800, false), share("bs-1", "p-aina", 1200, true), share("bs-3", "p-x", 0, true)];
    expect(invoicePayments(shares, participants, "Diner")).toEqual([
      { shareId: "bs-2", name: "Nabil", amountSen: 800, paidAt: null },
      { shareId: "bs-1", name: "Aina", amountSen: 1200, paidAt: "2026-12-09T10:05:00.000Z" },
      { shareId: "bs-3", name: "Diner", amountSen: 0, paidAt: "2026-12-09T10:05:00.000Z" },
    ]);
  });
});

describe("refundDueSen", () => {
  it("is owed only on a cancelled order that took money", () => {
    expect(refundDueSen(order, [])).toBe(0);
    expect(refundDueSen({ ...order, status: "Cancelled" }, [])).toBe(order.totalSen);
    const shares = [share("bs-1", "p-aina", 1200, true), share("bs-2", "p-nabil", 800, false), share("bs-3", "p-x", 0, true)];
    expect(refundDueSen({ status: "Cancelled", paidAt: null, totalSen: 2000 }, shares)).toBe(1200);
    expect(refundDueSen({ status: "Cancelled", paidAt: null, totalSen: 2000 }, [])).toBe(0);
    expect(
      refundDueSen({ status: "Cancelled", paidAt: null, totalSen: 2000 }, [share("bs-2", "p-nabil", 800, false)]),
    ).toBe(0);
  });
});

describe("promoState", () => {
  const promo: Promotion = {
    id: "promo-1",
    code: "RAYA10",
    percent: 10,
    validFrom: "2026-12-01T00:00:00.000Z",
    validTo: "2026-12-31T00:00:00.000Z",
    active: true,
  };

  it("is off, scheduled, active or expired", () => {
    const inside = new Date("2026-12-09T00:00:00.000Z");
    expect(promoState({ ...promo, active: false }, inside)).toBe("off");
    expect(promoState(promo, new Date("2026-11-30T00:00:00.000Z"))).toBe("scheduled");
    expect(promoState(promo, inside)).toBe("active");
    expect(promoState(promo, new Date("2026-12-31T00:00:01.000Z"))).toBe("expired");
  });
});
