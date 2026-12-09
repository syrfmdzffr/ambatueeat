import { describe, expect, it } from "vitest";
import { isPromoUsable, normalizePromoCode } from "./promo";
import type { Promotion } from "./types";

const promo: Promotion = {
  id: "promo-1",
  code: "RAYA10",
  percent: 10,
  validFrom: "2026-12-01T00:00:00.000Z",
  validTo: "2026-12-31T23:59:59.000Z",
  active: true,
};

describe("isPromoUsable", () => {
  const inside = new Date("2026-12-09T12:00:00.000Z");

  it("is false for null", () => {
    expect(isPromoUsable(null, inside)).toBe(false);
  });

  it("is false when inactive", () => {
    expect(isPromoUsable({ ...promo, active: false }, inside)).toBe(false);
  });

  it("is false when now is after validTo", () => {
    expect(isPromoUsable(promo, new Date("2027-01-01T00:00:00.000Z"))).toBe(false);
  });

  it("is false when now is before validFrom", () => {
    expect(isPromoUsable(promo, new Date("2026-11-30T23:59:59.000Z"))).toBe(false);
  });

  it("is true inside the window", () => {
    expect(isPromoUsable(promo, inside)).toBe(true);
  });
});

describe("normalizePromoCode", () => {
  it("trims and uppercases", () => {
    expect(normalizePromoCode(" raya10 ")).toBe("RAYA10");
  });
});
