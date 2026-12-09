import type { Item, Lang } from "./types";

/** Lowercases and strips accents (NFD, combining marks removed). */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * Plain text menu search: an item matches when every word of the query appears
 * in its EN name, BM name, or its description in `lang`. Keeps the input order
 * and keeps sold-out items (the UI disables them). Archived items are never shown. The hook plan 5's assistant
 * replaces or wraps.
 */
export function filterItems(items: Item[], query: string, lang: Lang): Item[] {
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const listed = items.filter((item) => !item.archived);
  if (words.length === 0) return listed;
  return listed.filter((item) => {
    const haystack = normalize(
      [item.nameEn, item.nameBm, lang === "bm" ? item.descBm : item.descEn].join(" "),
    );
    return words.every((w) => haystack.includes(w));
  });
}
