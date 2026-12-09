import type { Item } from "@/domain/types";

const NONE: Item[] = [];

/**
 * Dishes often ordered with what is in the cart. Plan 2 has no such data, so this is always
 * empty (and PairHint renders nothing); plan 5 fills it.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function usePairSuggestions(cartItemIds: string[]): Item[] {
  return NONE;
}
