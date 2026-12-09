import { describe, expect, it } from "vitest";
import { bm, cartSummary, columnCount, en, roleLabel, spiceLabel, t, tableLabel, tf } from "./dict";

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

  it("never shows diners or staff the build plan's internal numbering", () => {
    for (const [lang, dict] of [["en", en], ["bm", bm]] as const)
      for (const [key, text] of Object.entries(dict)) expect(text, `${lang}.${key}`).not.toMatch(/\b(plan|pelan) \d/i);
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

describe("kitchen copy", () => {
  it("has every kitchen key in EN and BM", () => {
    const keys = [
      "kitchenTitle",
      "kitchenActive",
      "kitchenFilter",
      "filterToday",
      "filterAll",
      "soundOn",
      "soundOff",
      "soundBlocked",
      "colReady",
      "columnCountOne",
      "columnCountMany",
      "kitchenEmpty",
      "paidAtTime",
      "cookedIn",
      "timerSincePaid",
      "timerWaiting",
      "nearTarget",
      "overTarget",
      "cancelOrder",
      "cancelTitle",
      "cancelBody",
      "cancelConfirm",
      "keepOrder",
      "newOrderAnnounce",
    ];
    for (const key of keys) {
      expect(en, key).toHaveProperty(key);
      expect(bm, key).toHaveProperty(key);
    }
    expect(tf("cancelTitle", "bm", { id: "A-041", table: "Meja 3" })).toBe("Batalkan pesanan A-041 untuk Meja 3?");
    expect(tf("overTarget", "en", { min: 12 })).toBe("Over the 12 min target");
  });

  it("BM uses the imperative 'batalkan' and 'kekalkan' (simpan means save)", () => {
    expect(bm.cancelOrder).toBe("Batalkan pesanan");
    expect(bm.keepOrder).toBe("Kekalkan pesanan");
  });

  it("columnCount is singular for one order in EN; BM has no plural", () => {
    expect(columnCount(1, "en")).toBe("1 order");
    expect(columnCount(3, "en")).toBe("3 orders");
    expect(columnCount(1, "bm")).toBe("1 pesanan");
    expect(columnCount(3, "bm")).toBe("3 pesanan");
  });

  it("tableLabel drops the seed's Table prefix", () => {
    expect(tableLabel({ name: "Table 3" }, "bm")).toBe("Meja 3");
    expect(tableLabel({ name: "Table 3" }, "en")).toBe("Table 3");
  });
});

describe("staff copy", () => {
  it("has every staff sign-in key in EN and BM", () => {
    const keys = [
      "signInTitle",
      "staffId",
      "password",
      "signIn",
      "signOut",
      "signInInvalid",
      "signInLimited",
      "authNotConfigured",
      "notAllowed",
      "notAllowedDemo",
      "viewAs",
      "roleOwner",
      "roleFullTime",
      "rolePartTime",
    ];
    for (const key of keys) {
      expect(en, key).toHaveProperty(key);
      expect(bm, key).toHaveProperty(key);
    }
    expect(tf("notAllowed", "en", { role: roleLabel("PartTime", "en") })).toBe("Your role (Part-time) can't open this page.");
    expect(roleLabel("FullTime", "bm")).toBe("Sepenuh masa");
  });
});
