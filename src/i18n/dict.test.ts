import { describe, expect, it } from "vitest";
import { bm, en, spiceLabel, t, tf } from "./dict";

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
