import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { filterItems } from "./menu-filter";

const items = buildSeed(new Date("2026-12-09T06:00:00.000Z")).items;
const names = (xs: { nameEn: string }[]) => xs.map((i) => i.nameEn);

describe("filterItems", () => {
  it("'nasi' matches the nasi dishes", () => {
    const found = names(filterItems(items, "nasi", "en"));
    expect(found).toEqual(expect.arrayContaining(["Nasi Lemak Ayam", "Nasi Pad Kra Pao"]));
    expect(found).not.toContain("Teh Tarik");
  });

  it("trims and ignores case", () => {
    expect(names(filterItems(items, "  TEH  ", "en"))).toContain("Teh Tarik");
  });

  it("matches every word in any order, in the chosen language", () => {
    expect(names(filterItems(items, "daging tom", "bm"))).toEqual(["Beef Tom Yum"]);
  });

  it("ignores accents", () => {
    expect(names(filterItems(items, "téh tàrik", "en"))).toContain("Teh Tarik");
  });

  it("an empty query returns every item in order", () => {
    expect(items).toHaveLength(25);
    expect(filterItems(items, "", "en")).toEqual(items);
    expect(filterItems(items, "   ", "en")).toEqual(items);
  });

  it("no match returns []", () => {
    expect(filterItems(items, "zzz", "en")).toEqual([]);
  });

  it("archived items are not on the diner menu", () => {
    const archived = items.map((i) => (i.nameEn === "Teh Tarik" ? { ...i, archived: true, available: false } : i));
    expect(names(filterItems(archived, "teh", "en"))).not.toContain("Teh Tarik");
    expect(filterItems(archived, "", "en")).toHaveLength(items.length - 1);
  });

  it("keeps sold-out items", () => {
    const soldOut = items.map((i) => (i.nameEn === "Teh Tarik" ? { ...i, available: false } : i));
    expect(names(filterItems(soldOut, "teh tarik", "en"))).toContain("Teh Tarik");
  });
});
