import { describe, expect, it } from "vitest";
import { formatRM } from "./money";
import { calcTotals } from "./pricing";

describe("calcTotals", () => {
  it("totals are exact in sen", () => {
    expect(calcTotals([{ qty: 3, unitPriceSen: 1290 }], 10)).toEqual({
      subtotalSen: 3870,
      serviceSen: 194,
      discountSen: 387,
      totalSen: 3677,
    });
  });

  it("applies no discount without a promo", () => {
    expect(calcTotals([{ qty: 3, unitPriceSen: 1290 }], null)).toEqual({
      subtotalSen: 3870,
      serviceSen: 194,
      discountSen: 0,
      totalSen: 4064,
    });
  });

  it("gives all zeros for an empty array", () => {
    expect(calcTotals([], 10)).toEqual({
      subtotalSen: 0,
      serviceSen: 0,
      discountSen: 0,
      totalSen: 0,
    });
  });

  it("never goes below zero", () => {
    expect(calcTotals([{ qty: 1, unitPriceSen: 1000 }], 200).totalSen).toBe(0);
  });
});

describe("formatRM", () => {
  it("formats zero", () => {
    expect(formatRM(0)).toBe("RM 0.00");
  });

  it("formats sen as ringgit with two decimals", () => {
    expect(formatRM(1290)).toBe("RM 12.90");
    expect(formatRM(5)).toBe("RM 0.05");
    expect(formatRM(123456)).toBe("RM 1234.56");
  });
});
