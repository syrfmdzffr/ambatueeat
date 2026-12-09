"use client";

import type { Item } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";
import { itemName } from "./item-card";
import type { DinerNotice } from "./use-my-lines";

/** The menu's and cart's error line (role="alert"). Renders nothing without a notice. */
export function NoticeBanner({ notice, items, lang }: { notice: DinerNotice; items: Item[]; lang: Lang }) {
  if (!notice) return null;
  const soldOut = notice.kind === "soldOut" ? items.find((i) => i.id === notice.itemId) : undefined;
  const text = soldOut
    ? tf("itemSoldOutNamed", lang, { item: itemName(soldOut, lang) })
    : t(notice.kind === "taken" ? "orderTakenByOther" : "genericError", lang);
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-800">
      {text}
    </p>
  );
}
