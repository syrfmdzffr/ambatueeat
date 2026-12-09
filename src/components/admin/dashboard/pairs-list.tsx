"use client";
// "Often ordered together": one row per pair, in its stronger direction, with the share of the
// first dish's orders that also had the second.
import { useId } from "react";
import type { PairRow } from "@/domain/insights";
import type { Item } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";
import { itemName } from "./format";

export function PairsList({ pairs, items, lang }: { pairs: PairRow[]; items: Item[]; lang: Lang }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-2xl border border-line bg-bg p-4 sm:p-5">
      <h2 id={titleId} className="text-base font-extrabold">
        {t("pairsTitle", lang)}
      </h2>
      {pairs.length === 0 ? (
        <p className="text-sm text-muted">{t("pairsNone", lang)}</p>
      ) : (
        <ul className="flex flex-col">
          {pairs.map((p) => {
            const a = itemName(items, p.itemId, lang);
            const b = itemName(items, p.withItemId, lang);
            return (
              <li key={`${p.itemId}+${p.withItemId}`} className="border-b border-chip py-2 last:border-b-0">
                <p className="text-[13px] font-semibold">
                  {a} + {b}
                </p>
                <p className="text-xs text-muted">
                  {tf("pairsShare", lang, { pct: Math.round(p.confidence * 100), item: a })}
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <p className="text-xs text-muted">{t("pairsNote", lang)}</p>
    </section>
  );
}
