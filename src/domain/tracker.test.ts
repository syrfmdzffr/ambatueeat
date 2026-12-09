import { describe, expect, it } from "vitest";
import { estimateReadyAt, formatClock, trackerSteps } from "./tracker";
import type { Item, Order } from "./types";

const order = (over: Partial<Order> = {}): Order => ({
  id: "A-041",
  tableId: "table-4",
  sessionId: "s-1",
  status: "New",
  promoId: null,
  items: [
    { itemId: "i-slow", participantId: null, qty: 1, unitPriceSen: 1350, remarks: "" },
    { itemId: "i-fast", participantId: null, qty: 2, unitPriceSen: 350, remarks: "" },
  ],
  subtotalSen: 2050,
  serviceSen: 103,
  discountSen: 0,
  totalSen: 2153,
  createdAt: "2026-12-09T11:40:00.000Z",
  paidAt: "2026-12-09T11:42:00.000Z",
  cookingAt: null,
  readyAt: null,
  servedAt: null,
  cancelledAt: null,
  ...over,
});

const menuItem = (id: string, prepTargetMin: number): Item => ({
  id,
  categoryId: "cat-x",
  nameEn: id,
  nameBm: id,
  descEn: "",
  descBm: "",
  priceSen: 100,
  imageUrl: null,
  halal: true,
  spiceLevel: 0,
  allergens: [],
  prepTargetMin,
  available: true,
  archived: false,
});
const menu = [menuItem("i-slow", 12), menuItem("i-fast", 8)];

describe("trackerSteps", () => {
  it("New: paid done, received now, the rest next", () => {
    const steps = trackerSteps(order());
    expect(steps.map((s) => [s.key, s.state])).toEqual([
      ["paid", "done"],
      ["received", "now"],
      ["cooking", "next"],
      ["ready", "next"],
      ["served", "next"],
    ]);
    expect(steps[0].at).toBe("2026-12-09T11:42:00.000Z");
    expect(steps[1].at).toBe("2026-12-09T11:42:00.000Z");
    expect(steps[2].at).toBeNull();
  });

  it("Cooking: cooking now at cookingAt", () => {
    const steps = trackerSteps(
      order({ status: "Cooking", cookingAt: "2026-12-09T11:45:00.000Z" }),
    );
    const cooking = steps.find((s) => s.key === "cooking");
    expect(cooking).toEqual({ key: "cooking", at: "2026-12-09T11:45:00.000Z", state: "now" });
    expect(steps.map((s) => s.state)).toEqual(["done", "done", "now", "next", "next"]);
  });

  it("Ready: ready now", () => {
    const steps = trackerSteps(
      order({
        status: "Ready",
        cookingAt: "2026-12-09T11:45:00.000Z",
        readyAt: "2026-12-09T11:55:00.000Z",
      }),
    );
    expect(steps.map((s) => s.state)).toEqual(["done", "done", "done", "now", "next"]);
  });

  it("Served: every step done", () => {
    const steps = trackerSteps(
      order({
        status: "Served",
        cookingAt: "2026-12-09T11:45:00.000Z",
        readyAt: "2026-12-09T11:55:00.000Z",
        servedAt: "2026-12-09T11:58:00.000Z",
      }),
    );
    expect(steps.every((s) => s.state === "done")).toBe(true);
    expect(steps[4].at).toBe("2026-12-09T11:58:00.000Z");
  });

  it("PendingPayment and Cancelled give []", () => {
    expect(trackerSteps(order({ status: "PendingPayment", paidAt: null }))).toEqual([]);
    expect(
      trackerSteps(order({ status: "Cancelled", cancelledAt: "2026-12-09T11:50:00.000Z" })),
    ).toEqual([]);
  });
});

describe("estimateReadyAt", () => {
  it("adds the slowest dish's prep time to cookingAt", () => {
    const cooking = order({ status: "Cooking", cookingAt: "2026-12-09T11:45:00.000Z" });
    const at = estimateReadyAt(cooking, menu);
    expect(at).toBe("2026-12-09T11:57:00.000Z");
    expect(formatClock(at as string, "en").replace(/\s/g, " ")).toBe("7:57 PM");
  });

  it("falls back to paidAt before cooking starts", () => {
    expect(estimateReadyAt(order(), menu)).toBe("2026-12-09T11:54:00.000Z");
  });

  it("ignores item ids that are not on the menu", () => {
    expect(estimateReadyAt(order(), [menuItem("i-fast", 8)])).toBe("2026-12-09T11:50:00.000Z");
  });

  it("unpaid gives null", () => {
    expect(estimateReadyAt(order({ status: "PendingPayment", paidAt: null }), menu)).toBeNull();
  });

  it("Ready gives readyAt", () => {
    const readyAt = "2026-12-09T11:53:00.000Z";
    expect(
      estimateReadyAt(
        order({ status: "Ready", cookingAt: "2026-12-09T11:45:00.000Z", readyAt }),
        menu,
      ),
    ).toBe(readyAt);
  });
});

describe("formatClock", () => {
  it("shows Malaysia time in BM", () => {
    expect(formatClock("2026-12-09T11:42:00.000Z", "bm").replace(/\s/g, " ")).toMatch(/^7:42 /);
  });
});
