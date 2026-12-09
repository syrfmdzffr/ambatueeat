"use client";
// Best and slowest sellers as bars. Each row shows the dish and its quantity as text; the bar is
// decoration (aria-hidden). Best in yellow, slowest in pale yellow, zero sellers in grey.
import { useId } from "react";
import { cx } from "@/components/ui/cx";
import type { SellerRow } from "@/domain/insights";
import type { Item } from "@/domain/types";
import { t, type Lang } from "@/i18n/dict";
import { itemName } from "./format";

function Bars({
  title,
  rows,
  max,
  items,
  lang,
  barClass,
}: {
  title: string;
  rows: SellerRow[];
  max: number;
  items: Item[];
  lang: Lang;
  barClass(row: SellerRow): string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <h3 id={id} className="text-xs font-extrabold tracking-wide text-muted uppercase">
        {title}
      </h3>
      <ul aria-labelledby={id} className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.itemId}>
            <div className="flex justify-between gap-3 text-[13px] font-semibold">
              <span className="min-w-0 truncate">{itemName(items, r.itemId, lang)}</span>
              <span className="tabular-nums">{r.qty}</span>
            </div>
            <div aria-hidden className="mt-1 h-2 rounded bg-chip">
              <div
                className={cx("h-2 rounded", barClass(r))}
                style={{ width: `${max > 0 ? Math.max(r.qty > 0 ? 2 : 0, (100 * r.qty) / max) : 0}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SellersBars({
  best,
  slowest,
  items,
  lang,
}: {
  best: SellerRow[];
  slowest: SellerRow[];
  items: Item[];
  lang: Lang;
}) {
  const titleId = useId();
  const max = Math.max(0, ...best.map((r) => r.qty), ...slowest.map((r) => r.qty));
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4 rounded-2xl border border-line bg-bg p-4 sm:p-5">
      <h2 id={titleId} className="text-base font-extrabold">
        {t("sellersTitle", lang)}
      </h2>
      {best.length === 0 ? <p className="text-sm text-muted">{t("sellersNone", lang)}</p> : null}
      {best.length > 0 ? (
        <Bars title={t("bestSellers", lang)} rows={best} max={max} items={items} lang={lang} barClass={() => "bg-brand"} />
      ) : null}
      {slowest.length > 0 ? (
        <Bars
          title={t("slowestSellers", lang)}
          rows={slowest}
          max={max}
          items={items}
          lang={lang}
          barClass={(r) => (r.qty > 0 ? "bg-brand-100" : "bg-[#D4D4D4]")}
        />
      ) : null}
    </section>
  );
}
