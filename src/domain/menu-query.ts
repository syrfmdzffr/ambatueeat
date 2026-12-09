// The menu assistant's rules: turns "spicy, under RM15, no beef" (or "pedas, bawah RM15,
// tiada daging") into a structured MenuQuery and applies it on top of filterItems.
// Pure code; no model is involved here.

import { t, tf, type DictKey } from "@/i18n/dict";
import { parseRinggit } from "./admin-input";
import { filterItems } from "./menu-filter";
import { formatRM } from "./money";
import type { Category, Item, Lang } from "./types";

export const MENU_QUERY_MAX = 120;

export const EXCLUSIONS = [
  "beef",
  "chicken",
  "mutton",
  "fish",
  "seafood",
  "shellfish",
  "peanuts",
  "nuts",
  "egg",
  "dairy",
  "gluten",
  "soy",
] as const;
export type ExclusionId = (typeof EXCLUSIONS)[number];

export interface MenuQuery {
  maxPriceSen: number | null;
  spice: "spicy" | "none" | null;
  /** De-duplicated, in EXCLUSIONS order. */
  exclude: ExclusionId[];
  categoryWords: { word: string; categoryId: string }[];
  /** Dish words found in some item's text. */
  text: string[];
}

/** `assistant`: any price, spice, exclusion or category was found. */
export interface ParsedMenuQuery {
  query: MenuQuery;
  unknown: string[];
  assistant: boolean;
}

interface ExclusionRule {
  /** Normalised words that name it after "no", "tanpa", … */
  words: string[];
  allergens: string[];
  /** Matched at the start of a word in the item's EN/BM name or description. */
  keywords: string[];
}

const EXCLUSION_RULES: Record<ExclusionId, ExclusionRule> = {
  beef: { words: ["beef", "daging", "lembu"], allergens: [], keywords: ["beef", "daging", "lembu"] },
  chicken: { words: ["chicken", "ayam"], allergens: [], keywords: ["chicken", "ayam"] },
  mutton: { words: ["mutton", "lamb", "kambing"], allergens: [], keywords: ["mutton", "kambing"] },
  fish: { words: ["fish", "ikan"], allergens: ["fish"], keywords: ["fish", "ikan"] },
  seafood: {
    words: ["seafood", "makanan laut"],
    allergens: ["fish", "shellfish"],
    keywords: ["prawn", "udang", "squid", "sotong"],
  },
  shellfish: {
    words: ["prawns", "prawn", "shrimp", "udang", "squid", "sotong", "shellfish"],
    allergens: ["shellfish"],
    keywords: ["prawn", "udang", "squid", "sotong"],
  },
  // "kacang" alone is peanuts; "kacang panjang" (long beans) and "kacang soya" are not.
  peanuts: { words: ["peanuts", "peanut", "kacang(?! panjang| soya)"], allergens: ["peanuts"], keywords: ["peanut"] },
  nuts: { words: ["nuts", "nut"], allergens: ["nuts", "peanuts"], keywords: [] },
  egg: { words: ["eggs", "egg", "telur"], allergens: ["egg"], keywords: ["egg", "telur"] },
  dairy: { words: ["dairy", "milk", "susu"], allergens: ["dairy"], keywords: [] },
  gluten: { words: ["gluten", "wheat", "gandum"], allergens: ["gluten"], keywords: [] },
  soy: { words: ["kacang soya", "soya", "soy"], allergens: ["soy"], keywords: [] },
};

/** Soft category words: an item passes when it is in the category or its name has the word. */
const CATEGORY_WORDS: Record<string, string> = {
  rice: "cat-nasi",
  nasi: "cat-nasi",
  thai: "cat-thai",
  side: "cat-lauk",
  sides: "cat-lauk",
  lauk: "cat-lauk",
  drink: "cat-minuman",
  drinks: "cat-minuman",
  minuman: "cat-minuman",
  air: "cat-minuman",
};

const STOP_WORDS = new Set([
  "and",
  "dan",
  "with",
  "dengan",
  "please",
  "i",
  "want",
  "nak",
  "saya",
  "something",
  "yang",
  "food",
  "makanan",
  "dish",
  "dishes",
  "hidangan",
  "any",
  "ada",
]);

// Phrase patterns, run on normalised text. `B` stands in for a word boundary that also
// works next to "<" and digits: no letter or digit just before.
const B = "(?<![\\p{L}\\p{N}])";
const E = "(?![\\p{L}\\p{N}])";
const NOT_SPICY = new RegExp(
  `${B}(?:not spicy|no spicy|no spice|tak nak pedas|tak pedas|tidak pedas|x pedas)${E}`,
  "gu",
);
// "RM15", "15", "15 ringgit" or "15rm": the unit is part of the amount, so it is never left over.
const AMOUNT = "(?:rm\\s*)?(\\d+(?:\\.\\d+)?)(?:\\s*(?:ringgit|rm)(?![\\p{L}\\p{N}]))?";
const PRICE_BEFORE = new RegExp(
  `${B}(?:under|below|less than|maximum|max|bawah|kurang dari|tak lebih dari|tak lebih|<)\\s*${AMOUNT}${E}`,
  "u",
);
const PRICE_AFTER = new RegExp(`${B}${AMOUNT}\\s*(?:and below|and under|or less|ke bawah)${E}`, "u");
const EXCLUSION_WORDS: [string, ExclusionId][] = EXCLUSIONS.flatMap((id) =>
  EXCLUSION_RULES[id].words.map((w): [string, ExclusionId] => [w, id]),
)
  // Longest first, so "kacang soya" wins over "kacang" and "makanan laut" over nothing.
  .sort((a, b) => b[0].length - a[0].length);
const EXCLUSION = new RegExp(
  `${B}(?:no|without|tiada|tanpa|tak nak|bukan)\\s+(${EXCLUSION_WORDS.map(([w]) => w).join("|")})${E}`,
  "gu",
);
const SPICY = new RegExp(`${B}(?:spicy|pedas|hot)${E}`, "gu");

/** Lowercases and strips accents (NFD, combining marks removed), as filterItems does. */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function itemText(item: Item): string {
  return normalize([item.nameEn, item.nameBm, item.descEn, item.descBm].join(" "));
}

/** True when `word` starts a word in `text`. */
function hasWordStart(text: string, word: string): boolean {
  return new RegExp(`${B}${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u").test(text);
}

function exclusionOf(word: string): ExclusionId | null {
  for (const [w, id] of EXCLUSION_WORDS) if (new RegExp(`^(?:${w})$`, "u").test(word)) return id;
  return null;
}

/** Parses diner text into constraints. Never throws; text past 120 characters is ignored. */
export function parseMenuQuery(input: string, items: Item[], categories: Category[]): ParsedMenuQuery {
  let text = ` ${normalize(input.trim().slice(0, MENU_QUERY_MAX))} `;
  const cut = (re: RegExp) => {
    text = text.replace(re, " ");
  };

  let spice: MenuQuery["spice"] = null;
  if (text.search(NOT_SPICY) >= 0) {
    spice = "none";
    cut(NOT_SPICY);
  }

  let maxPriceSen: number | null = null;
  for (const re of [PRICE_BEFORE, PRICE_AFTER]) {
    const m = re.exec(text);
    if (!m) continue;
    const sen = parseRinggit(m[1]);
    if (sen === null) continue;
    maxPriceSen = sen;
    text = text.slice(0, m.index) + " " + text.slice(m.index + m[0].length);
    break;
  }

  const excluded = new Set<ExclusionId>();
  for (const m of text.matchAll(EXCLUSION)) {
    const id = exclusionOf(m[1]);
    if (id) excluded.add(id);
  }
  cut(EXCLUSION);

  if (text.search(SPICY) >= 0) {
    if (spice === null) spice = "spicy";
    cut(SPICY);
  }

  const categoryIds = new Set(categories.map((c) => c.id));
  const texts = items.filter((i) => !i.archived).map(itemText);
  const categoryWords: MenuQuery["categoryWords"] = [];
  const dishWords: string[] = [];
  const unknown: string[] = [];
  const words = text
    .split(/[^\p{L}\p{N}.]+/u)
    .map((w) => w.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
  for (const word of words) {
    if (STOP_WORDS.has(word)) continue;
    const categoryId = CATEGORY_WORDS[word];
    if (categoryId && categoryIds.has(categoryId)) {
      if (!categoryWords.some((c) => c.word === word)) categoryWords.push({ word, categoryId });
      continue;
    }
    if (texts.some((tx) => hasWordStart(tx, word))) {
      if (!dishWords.includes(word)) dishWords.push(word);
      continue;
    }
    if (!unknown.includes(word)) unknown.push(word);
  }

  const query: MenuQuery = {
    maxPriceSen,
    spice,
    exclude: EXCLUSIONS.filter((id) => excluded.has(id)),
    categoryWords,
    text: dishWords,
  };
  const assistant =
    maxPriceSen !== null || spice !== null || query.exclude.length > 0 || categoryWords.length > 0;
  return { query, unknown, assistant };
}

/** True when the item has one of the exclusion's allergens, or its EN/BM name or description names it. */
export function isExcluded(item: Item, id: ExclusionId): boolean {
  const rule = EXCLUSION_RULES[id];
  if (rule.allergens.some((a) => item.allergens.includes(a))) return true;
  if (rule.keywords.length === 0) return false;
  const text = itemText(item);
  return rule.keywords.some((k) => hasWordStart(text, k));
}

/** Every constraint holds: price cap (inclusive), spice, exclusions, soft categories and dish words. */
export function itemMatches(item: Item, q: MenuQuery, lang: Lang): boolean {
  if (item.archived) return false;
  if (q.maxPriceSen !== null && item.priceSen > q.maxPriceSen) return false;
  if (q.spice === "spicy" && item.spiceLevel < 2) return false;
  if (q.spice === "none" && item.spiceLevel !== 0) return false;
  if (q.exclude.some((id) => isExcluded(item, id))) return false;
  if (q.categoryWords.length > 0) {
    const name = normalize(`${item.nameEn} ${item.nameBm}`);
    if (!q.categoryWords.every((c) => item.categoryId === c.categoryId || name.includes(c.word))) return false;
  }
  if (q.text.length > 0 && filterItems([item], q.text.join(" "), lang).length === 0) return false;
  return true;
}

/**
 * Plain search (no constraint found): exactly filterItems on the raw text.
 * Assistant mode: matching items first, in input order, then the rest. Archived items never appear.
 */
export function applyMenuQuery(
  items: Item[],
  parsed: ParsedMenuQuery,
  rawText: string,
  lang: Lang,
): { matches: Item[]; others: Item[] } {
  if (!parsed.assistant) return { matches: filterItems(items, rawText, lang), others: [] };
  const matches: Item[] = [];
  const others: Item[] = [];
  for (const item of items) {
    if (item.archived) continue;
    (itemMatches(item, parsed.query, lang) ? matches : others).push(item);
  }
  return { matches, others };
}

/** The summary chips: ["Spicy", "Up to RM 15.00", "No beef"] (BM: ["Pedas", "Hingga RM 15.00", "Tiada daging"]). */
export function describeMenuQuery(q: MenuQuery, lang: Lang): string[] {
  const parts: string[] = [];
  if (q.spice === "spicy") parts.push(t("aqSpicy", lang));
  if (q.spice === "none") parts.push(t("aqNotSpicy", lang));
  if (q.maxPriceSen !== null) parts.push(tf("aqUpTo", lang, { amount: formatRM(q.maxPriceSen) }));
  for (const id of q.exclude) parts.push(tf("aqNo", lang, { what: t(`excl_${id}` as DictKey, lang) }));
  return parts;
}
