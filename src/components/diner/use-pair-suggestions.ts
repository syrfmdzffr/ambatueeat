"use client";
// Dishes often ordered with what is in the cart, from the store's public pairs (the last 30 days
// of orders). Pairs load once per mount: they change slowly, so staleness is fine.
import { useEffect, useMemo, useState } from "react";
import { useStore } from "@/data/store-provider";
import { suggestPairs, type PublicPair } from "@/domain/insights";
import type { Item } from "@/domain/types";
import { createLatestOnly } from "@/lib/latest-only";

const NONE: PublicPair[] = [];

/** Up to 2 listed, available dishes not in the cart; [] while loading or when the load fails. */
export function usePairSuggestions(cartItemIds: string[], items: Item[]): Item[] {
  const store = useStore();
  const [rules, setRules] = useState<PublicPair[]>(NONE);
  const [latest] = useState(createLatestOnly);

  useEffect(() => {
    let live = true;
    latest(() => store.getPairings()).then(
      (r) => {
        if (live && r.current) setRules(r.value);
      },
      (r: { error: unknown }) => console.error("[diner] getPairings failed", r.error),
    );
    return () => {
      live = false;
    };
  }, [latest, store]);

  const key = cartItemIds.join("\n");
  return useMemo(
    () => (rules.length === 0 ? [] : suggestPairs(rules, key ? key.split("\n") : [], items, 2)),
    [rules, key, items],
  );
}
