"use client";
// The four KPI tiles: sales, orders, average prep and average bill, each with its change against
// the comparison period. The change is always written out ("+12% vs last Wed", "+1m 10s slower"),
// with an arrow and a colour as extras: green when it is good news, red when it is not (for prep,
// higher is worse).
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useId } from "react";
import { Card } from "@/components/ui/card";
import { delta, formatMinSec, type Insights } from "@/domain/insights";
import { formatRM, formatRMGrouped } from "@/domain/money";
import { t, tf, type Lang } from "@/i18n/dict";

type Trend = "good" | "bad" | "flat";

interface TileModel {
  label: string;
  value: string;
  change: { text: string; trend: Trend; up: boolean } | null;
}

const sign = (n: number) => (n > 0 ? "+" : n < 0 ? "-" : "");

/** "Sales today", "Sales, 7 days", "Sales, 30 days", or "Sales" for a custom range. */
export function salesLabel(insights: Insights, lang: Lang): string {
  const r = insights.range;
  if (!("preset" in r)) return t("kpiSales", lang);
  if (r.preset === "today") return t("kpiSalesToday", lang);
  return tf("kpiSalesIn", lang, { range: t(r.preset === "7d" ? "range7d" : "range30d", lang) });
}

function trendOf(abs: number, higherIsBetter: boolean): Trend {
  if (abs === 0) return "flat";
  return abs > 0 === higherIsBetter ? "good" : "bad";
}

export function kpiTiles(insights: Insights, lang: Lang, compareLabel: string): TileModel[] {
  const cur = insights.kpis;
  const prev = insights.previousKpis;

  const sales = delta(cur.salesSen, prev.salesSen);
  const orders = delta(cur.orders, prev.orders);
  const prep = delta(cur.avgPrepSec, prev.avgPrepSec);
  const bill = delta(cur.avgBillSen, prev.avgBillSen);

  return [
    {
      label: salesLabel(insights, lang),
      value: formatRMGrouped(cur.salesSen),
      change: sales && {
        text: `${sign(sales.abs)}${Math.abs(Math.round(sales.pct ?? 0))}% ${compareLabel}`,
        trend: trendOf(sales.abs, true),
        up: sales.abs > 0,
      },
    },
    {
      label: t("kpiOrders", lang),
      value: String(cur.orders),
      change: orders && {
        text: `${sign(orders.abs)}${Math.abs(orders.abs)} ${compareLabel}`,
        trend: trendOf(orders.abs, true),
        up: orders.abs > 0,
      },
    },
    {
      label: t("kpiAvgPrep", lang),
      value: cur.avgPrepSec === null ? "—" : formatMinSec(cur.avgPrepSec),
      change: prep && {
        // "1m 3s slower", never "+1m 3s slower" or "-1m 3s faster": the word carries the direction.
        text: `${tf(prep.abs > 0 ? "slower" : "faster", lang, { t: formatMinSec(Math.abs(prep.abs)) })} ${compareLabel}`,
        trend: trendOf(prep.abs, false),
        up: prep.abs > 0,
      },
    },
    {
      label: t("kpiAvgBill", lang),
      value: cur.avgBillSen === null ? "—" : formatRM(cur.avgBillSen),
      change: bill && {
        text: `${sign(bill.abs)}${formatRM(Math.abs(bill.abs))} ${compareLabel}`,
        trend: trendOf(bill.abs, true),
        up: bill.abs > 0,
      },
    },
  ];
}

const TREND_CLASS: Record<Trend, string> = {
  good: "text-[#15803D]",
  bad: "text-[#B91C1C]",
  flat: "text-muted",
};

function Tile({ tile, lang }: { tile: TileModel; lang: Lang }) {
  const id = useId();
  const { change } = tile;
  const Arrow = change?.up ? ArrowUpRight : ArrowDownRight;
  return (
    <section aria-labelledby={id}>
      <Card className="flex h-full flex-col gap-1 p-4">
        <h3 id={id} className="text-xs font-semibold text-muted">
          {tile.label}
        </h3>
        <p className="text-[26px] leading-tight font-extrabold tabular-nums">{tile.value}</p>
        {change ? (
          <p className={`flex items-center gap-1 text-xs font-bold ${TREND_CLASS[change.trend]}`}>
            {change.trend === "flat" ? null : <Arrow aria-hidden size={14} />}
            <span>{change.text}</span>
          </p>
        ) : (
          <p className="text-xs font-bold text-muted">{t("noEarlierData", lang)}</p>
        )}
      </Card>
    </section>
  );
}

export function KpiTiles({ insights, lang, compareLabel }: { insights: Insights; lang: Lang; compareLabel: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="sr-only">
        {t("kpiTitle", lang)}
      </h2>
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {kpiTiles(insights, lang, compareLabel).map((tile) => (
          <Tile key={tile.label} tile={tile} lang={lang} />
        ))}
      </div>
    </section>
  );
}
