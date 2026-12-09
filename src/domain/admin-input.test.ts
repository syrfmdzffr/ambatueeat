import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import {
  checkEmployee,
  checkItem,
  checkPassword,
  checkPromotion,
  checkTable,
  parseRinggit,
  ringgitInput,
  type ItemInput,
  type PromotionInput,
} from "./admin-input";

const seed = buildSeed(new Date("2026-12-09T11:00:00.000Z"));
const nasiLemak = seed.items.find((i) => i.id === "item-nasi-lemak-ayam")!;
const baseItem: ItemInput = {
  categoryId: nasiLemak.categoryId,
  nameEn: nasiLemak.nameEn,
  nameBm: nasiLemak.nameBm,
  descEn: nasiLemak.descEn,
  descBm: nasiLemak.descBm,
  priceSen: nasiLemak.priceSen,
  imageUrl: nasiLemak.imageUrl,
  halal: nasiLemak.halal,
  spiceLevel: nasiLemak.spiceLevel,
  allergens: [...nasiLemak.allergens],
  prepTargetMin: nasiLemak.prepTargetMin,
  available: nasiLemak.available,
};

function itemErrors(patch: Partial<ItemInput>) {
  const r = checkItem({ ...baseItem, ...patch });
  return r.ok ? {} : r.errors;
}

describe("parseRinggit", () => {
  it("parses without float drift", () => {
    expect(parseRinggit("12.9")).toBe(1290);
    expect(parseRinggit("RM 12.90")).toBe(1290);
    expect(parseRinggit(" 1.15 ")).toBe(115);
    expect(parseRinggit("0.01")).toBe(1);
    expect(parseRinggit("9999.99")).toBe(999999);
    for (const bad of ["", "abc", "-1", "12.999", "1e3", "0", "0.00", "10000"]) {
      expect(parseRinggit(bad), bad).toBeNull();
    }
  });

  it("ringgitInput prefills the price field", () => {
    expect(ringgitInput(1290)).toBe("12.90");
    expect(ringgitInput(5)).toBe("0.05");
  });
});

describe("checkItem", () => {
  it("accepts the seed's Nasi Lemak and trims names", () => {
    const r = checkItem({ ...baseItem, nameEn: "  Nasi Lemak  " });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.nameEn).toBe("Nasi Lemak");
  });

  it("field errors", () => {
    expect(itemErrors({ nameEn: "" }).nameEn).toBe("required");
    expect(itemErrors({ nameEn: "x".repeat(61) }).nameEn).toBe("tooLong");
    expect(itemErrors({ priceSen: 0 }).priceSen).toBe("outOfRange");
    expect(itemErrors({ priceSen: 12.5 }).priceSen).toBe("outOfRange");
    expect(itemErrors({ spiceLevel: 4 as 0 }).spiceLevel).toBe("outOfRange");
    expect(itemErrors({ prepTargetMin: 0 }).prepTargetMin).toBe("outOfRange");
    expect(itemErrors({ allergens: ["beef"] }).allergens).toBe("format");
    expect(itemErrors({ imageUrl: "javascript:alert(1)" }).imageUrl).toBe("format");
    expect(itemErrors({ imageUrl: "data:image/png;base64,xx" }).imageUrl).toBe("format");
    expect(itemErrors({ categoryId: "" }).categoryId).toBe("required");

    const empty = checkItem({ ...baseItem, imageUrl: "" });
    expect(empty.ok && empty.value.imageUrl).toBeNull();
    const deduped = checkItem({ ...baseItem, allergens: ["fish", "egg", "fish"] });
    expect(deduped.ok && deduped.value.allergens).toEqual(["egg", "fish"]);
  });
});

describe("checkPromotion", () => {
  const base: PromotionInput = {
    code: " raya10 ",
    percent: 10,
    validFrom: "2026-12-01T00:00:00.000Z",
    validTo: "2026-12-31T00:00:00.000Z",
    active: true,
  };
  const errors = (patch: Partial<PromotionInput>) => {
    const r = checkPromotion({ ...base, ...patch });
    return r.ok ? {} : r.errors;
  };

  it("normalises the code and checks percent and window", () => {
    const r = checkPromotion(base);
    expect(r.ok && r.value.code).toBe("RAYA10");
    expect(errors({ code: "RAYA 10" }).code).toBe("format");
    expect(errors({ code: "AB" }).code).toBe("format");
    expect(errors({ percent: 0 }).percent).toBe("outOfRange");
    expect(errors({ percent: 101 }).percent).toBe("outOfRange");
    expect(checkPromotion({ ...base, percent: 100 }).ok).toBe(true);
    expect(errors({ validTo: base.validFrom }).validTo).toBe("order");
    expect(errors({ validFrom: "soon" }).validFrom).toBe("format");
  });
});

describe("checkEmployee", () => {
  it("ties role, type and hourly rate", () => {
    const errors = (input: Parameters<typeof checkEmployee>[0]) => {
      const r = checkEmployee(input);
      return r.ok ? {} : r.errors;
    };
    expect(errors({ name: "Siti", role: "PartTime", type: "FullTime", hourlyRateSen: null }).type).toBe(
      "mismatch",
    );
    expect(
      errors({ name: "Siti", role: "PartTime", type: "PartTime", hourlyRateSen: null }).hourlyRateSen,
    ).toBe("outOfRange");
    expect(
      errors({ name: "Siti", role: "FullTime", type: "FullTime", hourlyRateSen: 1100 }).hourlyRateSen,
    ).toBe("mismatch");
    expect(checkEmployee({ name: " Asyraf ", role: "Owner", type: "FullTime", hourlyRateSen: null })).toEqual({
      ok: true,
      value: { name: "Asyraf", role: "Owner", type: "FullTime", hourlyRateSen: null },
    });
  });
});

describe("checkPassword", () => {
  it("counts UTF-8 bytes", () => {
    expect(checkPassword("1234567")).toBe("outOfRange");
    expect(checkPassword("12345678")).toBeNull();
    expect(checkPassword("a".repeat(72))).toBeNull();
    expect(checkPassword("a".repeat(73))).toBe("outOfRange");
    expect(checkPassword("é".repeat(25))).toBeNull();
    expect(checkPassword("é".repeat(37))).toBe("outOfRange");
  });
});

describe("checkTable", () => {
  it("needs a name", () => {
    expect(checkTable({ name: "  " })).toEqual({ ok: false, errors: { name: "required" } });
    expect(checkTable({ name: " Patio 1 " })).toEqual({ ok: true, value: { name: "Patio 1" } });
    expect(checkTable({ name: "x".repeat(31) })).toEqual({ ok: false, errors: { name: "tooLong" } });
  });
});
