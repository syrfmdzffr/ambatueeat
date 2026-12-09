import { describe, expect, it } from "vitest";
import { bm, en, t } from "./dict";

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
