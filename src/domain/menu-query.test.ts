import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { filterItems } from "./menu-filter";
import {
  applyMenuQuery,
  describeMenuQuery,
  isExcluded,
  MENU_QUERY_MAX,
  parseMenuQuery,
  type ParsedMenuQuery,
} from "./menu-query";
import type { Item } from "./types";

const INSIGHTS_NOW = new Date("2026-12-09T11:00:00.000Z");
const { items, categories } = buildSeed(INSIGHTS_NOW);
const parse = (text: string) => parseMenuQuery(text, items, categories);
const matchIds = (text: string, lang: "en" | "bm" = "en") =>
  applyMenuQuery(items, parse(text), text, lang).matches.map((i) => i.id);
const byId = (id: string) => items.find((i) => i.id === id)!;

describe("parseMenuQuery", () => {
  it("parses the mockup query in English", () => {
    const p = parse("spicy, under RM15, no beef");
    expect(p.query).toMatchObject({ maxPriceSen: 1500, spice: "spicy", exclude: ["beef"], text: [] });
    expect(p.unknown).toEqual([]);
    expect(p.assistant).toBe(true);
  });

  it("parses the same query in BM", () => {
    expect(parse("pedas, bawah RM15, tiada daging").query).toEqual(parse("spicy, under RM15, no beef").query);
  });

  it("the mockup query matches spicy dishes under RM15 without beef", () => {
    const ids = matchIds("spicy, under RM15, no beef");
    expect(ids).toEqual(expect.arrayContaining(["item-nasi-pad-kra-pao", "item-nasi-ayam-penyet"]));
    expect(ids).not.toContain("item-beef-tom-yum");
    expect(ids).not.toContain("item-asam-pedas-ikan");
    for (const id of ids) expect(byId(id).spiceLevel).toBeGreaterThanOrEqual(2);
    const all = applyMenuQuery(items, parse("spicy, under RM15, no beef"), "", "en");
    expect(all.matches.length + all.others.length).toBe(items.length);
  });

  it("price forms", () => {
    for (const text of [
      "below rm 12.90",
      "max RM12.9",
      "< 12.90",
      "RM12.90 and below",
      "RM12.90 ke bawah",
      "kurang dari RM12.90",
      "under 12.90 ringgit",
      "bawah 12.90 ringgit",
      "12.90rm and under",
      "RM12.90 or less",
    ])
      expect(parse(text).query.maxPriceSen, text).toBe(1290);
    const bare = parse("under RM");
    expect(bare.query.maxPriceSen).toBeNull();
    expect(bare.unknown).toContain("rm");
    expect(parse("under RM1.234").query.maxPriceSen).toBeNull();
    // The unit is part of the amount: nothing is left over as an unknown word.
    expect(parse("tak pedas bawah 10 ringgit")).toMatchObject({ unknown: [], query: { maxPriceSen: 1000, spice: "none" } });
    for (const id of matchIds("under RM12.90")) expect(byId(id).priceSen).toBeLessThanOrEqual(1290);
    expect(matchIds("under RM12.90")).toContain("item-nasi-lemak-ayam"); // 1290: the cap is inclusive
  });

  it("not spicy wins over spicy", () => {
    for (const text of ["not spicy", "tak pedas", "tidak pedas"]) {
      expect(parse(text).query.spice, text).toBe("none");
      const ids = matchIds(text);
      expect(ids.length).toBeGreaterThan(0);
      for (const id of ids) expect(byId(id).spiceLevel).toBe(0);
    }
  });

  it("exclusions use allergens and EN/BM words", () => {
    const peanuts = ["item-nasi-lemak-ayam", "item-pad-thai-udang", "item-som-tam"];
    for (const text of ["without peanuts", "tanpa kacang"]) {
      expect(parse(text).query.exclude, text).toEqual(["peanuts"]);
      const ids = matchIds(text);
      for (const id of peanuts) expect(ids, text).not.toContain(id);
      expect(ids).toContain("item-teh-tarik");
    }
    const noSeafood = matchIds("no seafood");
    for (const item of items)
      if (item.allergens.includes("fish") || item.allergens.includes("shellfish"))
        expect(noSeafood).not.toContain(item.id);
    const noChicken = matchIds("no chicken");
    expect(noChicken).not.toContain("item-nasi-lemak-ayam");
    expect(noChicken).not.toContain("item-nasi-kerabu");
    expect(isExcluded(byId("item-som-tam"), "peanuts")).toBe(true);
    const longBeans: Item = { ...byId("item-kangkung-belacan"), descBm: "Kacang panjang goreng.", allergens: [] };
    expect(isExcluded(longBeans, "peanuts")).toBe(false);
    expect(parse("no beef, tanpa ayam, no beef").query.exclude).toEqual(["beef", "chicken"]);
  });

  it("category words are soft", () => {
    const drinks = parse("drinks under RM4");
    expect(drinks.query.categoryWords).toEqual([{ word: "drinks", categoryId: "cat-minuman" }]);
    const ids = matchIds("drinks under RM4");
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(byId(id).categoryId).toBe("cat-minuman");
      expect(byId(id).priceSen).toBeLessThanOrEqual(400);
    }
    expect(matchIds("nasi pad kra pao")).toContain("item-nasi-pad-kra-pao");
  });

  it("plain text stays plain search", () => {
    const p = parse("tom yum");
    expect(p.assistant).toBe(false);
    expect(applyMenuQuery(items, p, "tom yum", "en")).toEqual({
      matches: filterItems(items, "tom yum", "en"),
      others: [],
    });
    const z = parse("zzz");
    expect(applyMenuQuery(items, z, "zzz", "en").matches).toEqual([]);
    expect(z.unknown).toEqual(["zzz"]);
  });

  it("unknown words are reported, not filtered on", () => {
    const p = parse("spicy and cheap");
    expect(p.unknown).toEqual(["cheap"]);
    expect(matchIds("spicy and cheap")).toEqual(matchIds("spicy"));
  });

  it("input longer than 120 characters is cut, never thrown on", () => {
    const long = "spicy ".repeat(40) + "no beef";
    expect(long.length).toBeGreaterThan(MENU_QUERY_MAX);
    let p: ParsedMenuQuery | undefined;
    expect(() => (p = parse(long))).not.toThrow();
    expect(p!.query.spice).toBe("spicy");
    expect(p!.query.exclude).toEqual([]); // "no beef" was past the cut
    expect(() => parse("<".repeat(5000))).not.toThrow();
  });

  it("archived items are never shown", () => {
    const archived = items.map((i) => (i.id === "item-teh-tarik" ? { ...i, archived: true } : i));
    const r = applyMenuQuery(archived, parseMenuQuery("not spicy", archived, categories), "not spicy", "en");
    expect([...r.matches, ...r.others].map((i) => i.id)).not.toContain("item-teh-tarik");
  });
});

describe("describeMenuQuery", () => {
  it("describes the constraints in EN and BM", () => {
    const q = parse("spicy, under RM15, no beef").query;
    expect(describeMenuQuery(q, "en")).toEqual(["Spicy", "Up to RM 15.00", "No beef"]);
    expect(describeMenuQuery(q, "bm")).toEqual(["Pedas", "Hingga RM 15.00", "Tiada daging"]);
    expect(describeMenuQuery(parse("not spicy").query, "en")).toEqual(["Not spicy"]);
  });
});
