// @vitest-environment node
// The AI fallback's pure guards: what the model may return, what it is shown, and how an IP is kept.
import { describe, expect, it } from "vitest";
import { buildSeed } from "@/data/seed";
import { AI_MENU_MAX, aiMenu, aiSystemPrompt, ipKey, validateAiItemIds } from "./ai-answer";

const INSIGHTS_NOW = new Date("2026-12-09T11:00:00.000Z");
const seed = buildSeed(INSIGHTS_NOW);

describe("validateAiItemIds", () => {
  it("one unknown or archived id rejects the whole answer", () => {
    const items = seed.items;
    expect(validateAiItemIds({ itemIds: ["item-teh-tarik", "item-x"] }, items)).toBeNull();
    const archived = items.map((i) => (i.id === "item-limau-ais" ? { ...i, archived: true } : i));
    expect(validateAiItemIds({ itemIds: ["item-teh-tarik", "item-limau-ais"] }, archived)).toBeNull();
    expect(validateAiItemIds({ itemIds: ["item-teh-tarik", "item-teh-tarik"] }, items)).toEqual(["item-teh-tarik"]);
    expect(validateAiItemIds("item-teh-tarik", items)).toBeNull();
    expect(validateAiItemIds({ ids: [] }, items)).toBeNull();
    expect(validateAiItemIds(null, items)).toBeNull();
    expect(validateAiItemIds({ itemIds: [1] }, items)).toBeNull();
    expect(validateAiItemIds({ itemIds: ["item-teh-tarik"], note: "hi" }, items)).toBeNull();
    expect(validateAiItemIds([["item-teh-tarik"]], items)).toBeNull();
    const many = Array.from({ length: 26 }, () => "item-teh-tarik");
    expect(validateAiItemIds({ itemIds: many }, items)).toBeNull();
  });

  it("keeps the model's order and drops sold-out dishes", () => {
    const soldOut = seed.items.map((i) => (i.id === "item-limau-ais" ? { ...i, available: false } : i));
    expect(
      validateAiItemIds({ itemIds: ["item-limau-ais", "item-teh-tarik", "item-nasi-lemak-ayam"] }, soldOut),
    ).toEqual(["item-teh-tarik", "item-nasi-lemak-ayam"]);
    expect(validateAiItemIds({ itemIds: [] }, seed.items)).toEqual([]);
  });
});

describe("aiMenu", () => {
  it("aiMenu sends names, tags and prices only", () => {
    const items = seed.items.map((i) => (i.id === "item-limau-ais" ? { ...i, archived: true } : i));
    const menu = aiMenu(items, seed.categories);
    expect(menu.length).toBe(seed.items.length - 1);
    expect(menu.some((m) => m.id === "item-limau-ais")).toBe(false);
    for (const entry of menu) {
      expect(Object.keys(entry).sort()).toEqual(
        ["allergens", "category", "halal", "id", "nameBm", "nameEn", "priceRM", "spiceLevel"].sort(),
      );
      expect(entry).not.toHaveProperty("descEn");
    }
    const nasi = menu.find((m) => m.id === "item-nasi-lemak-ayam")!;
    expect(nasi.priceRM).toBe("12.90");
    expect(nasi.category).toBe("Rice");
  });

  it("caps the menu at 200 dishes", () => {
    const base = seed.items[0];
    const many = Array.from({ length: 250 }, (_, n) => ({ ...base, id: `item-${n}` }));
    expect(aiMenu(many, seed.categories)).toHaveLength(AI_MENU_MAX);
  });

  it("the system prompt carries the menu as JSON and no descriptions", () => {
    const menu = aiMenu(seed.items, seed.categories);
    const prompt = aiSystemPrompt(menu);
    expect(prompt).toContain(JSON.stringify(menu));
    expect(prompt).not.toContain(seed.items[0].descEn);
  });
});

describe("ipKey", () => {
  it("ipKey hides the IP and changes daily", () => {
    const a = ipKey("2026-12-09", "1.2.3.4");
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(a).not.toContain("1.2.3.4");
    expect(ipKey("2026-12-10", "1.2.3.4")).not.toBe(a);
    expect(ipKey("2026-12-09", "1.2.3.4")).toBe(a);
  });
});
