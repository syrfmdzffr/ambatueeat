import { describe, expect, it } from "vitest";
import { bm, cartSummary, en, spiceLabel, t, tf } from "./dict";

describe("dict", () => {
  it("translates a key to BM", () => {
    expect(t("add", "bm")).toBe("Tambah");
    expect(t("add", "en")).toBe("Add");
  });

  it("has every EN key in BM, none empty", () => {
    for (const key of Object.keys(en)) {
      expect(bm, key).toHaveProperty(key);
      expect((bm as Record<string, string>)[key].trim(), key).not.toBe("");
    }
    expect(Object.keys(bm).sort()).toEqual(Object.keys(en).sort());
  });
});

describe("tf", () => {
  it("fills {name} placeholders", () => {
    expect(tf("tableLabel", "bm", { name: "4" })).toBe("Meja 4");
    expect(tf("sharedCart", "en", { n: 3, names: "You, Zahid, Nabil" })).toBe(
      "3 people sharing this table's cart: You, Zahid, Nabil",
    );
  });

  it("leaves unknown placeholders as they are", () => {
    expect(tf("tableLabel", "en", { x: 1 })).toBe("Table {name}");
  });
});

describe("spiceLabel", () => {
  it("shows the level out of 3", () => {
    expect(spiceLabel(2, "en")).toBe("Spicy 2/3");
    expect(spiceLabel(3, "bm")).toBe("Pedas 3/3");
  });
});

describe("cartSummary", () => {
  it("is singular for one item in EN; BM has no plural", () => {
    expect(cartSummary(1, "en")).toBe("View cart · 1 item");
    expect(cartSummary(2, "en")).toBe("View cart · 2 items");
    expect(cartSummary(1, "bm")).toBe("Lihat troli · 1 item");
    expect(cartSummary(3, "bm")).toBe("Lihat troli · 3 item");
  });

  it("BM says how many more people are still to pay", () => {
    expect(tf("waitingForOthers", "bm", { n: 2 })).toBe("Menunggu 2 orang lagi membayar");
  });
});
