// CSV for the Owner's reports, built in the browser from an Insights object (no extra route).
// RFC 4180 quoting, CRLF rows, and a UTF-8 BOM so Excel reads BM text correctly. Dish names are
// typed by staff, so a text cell that a spreadsheet would run as a formula (= + - @, tab, CR, LF,
// after leading spaces too, or full-width) is
// prefixed with ' and quoted.
import { t, type Lang } from "@/i18n/dict";
import type { Insights } from "./insights";
import type { Item } from "./types";

const BOM = "﻿";
// A formula trigger at the start, also after leading spaces or line breaks (some spreadsheets trim
// them before deciding) and in its full-width form (＝ ＋ － ＠), which some locales also run.
const FORMULA_START = /^[\s\u3000]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/;
const NEEDS_QUOTES = /[",\r\n]/;

/** One CSV cell. Numbers are written as they are; text is defused and quoted when it needs to be. */
export function csvCell(v: string | number): string {
  if (typeof v === "number") return String(v);
  if (FORMULA_START.test(v)) return `"'${v.replace(/"/g, '""')}"`;
  return NEEDS_QUOTES.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** A BOM, then the rows joined by CRLF (no trailing line break). */
export function toCsv(rows: (string | number)[][]): string {
  return BOM + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
}

/** Integer sen as plain ringgit for a spreadsheet: 1290 -> "12.90" (no "RM", no grouping). */
function ringgit(sen: number): string {
  const abs = Math.abs(Math.round(sen));
  return `${sen < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Date, Orders, Sales (RM), Average bill (RM): one row per Malaysia day. */
export function dailyCsv(insights: Insights, lang: Lang): string {
  return toCsv([
    [t("colDate", lang), t("colOrders", lang), t("colSales", lang), t("colAvgBill", lang)],
    ...insights.daily.map((d) => [d.ymd, d.orders, ringgit(d.salesSen), d.avgBillSen === null ? "" : ringgit(d.avgBillSen)]),
  ]);
}

/** Dish, Category id, Quantity, Sales (RM), Median prep (min), Prep target (min): one row per dish. */
export function dishesCsv(insights: Insights, items: Item[], lang: Lang): string {
  const byId = new Map(items.map((i) => [i.id, i]));
  const prep = new Map(insights.prep.map((r) => [r.itemId, r]));
  return toCsv([
    [
      t("colDish", lang),
      t("colCategoryId", lang),
      t("colQuantity", lang),
      t("colSales", lang),
      t("colMedianPrep", lang),
      t("colTarget", lang),
    ],
    ...insights.sellers.byItem.map((row) => {
      const item = byId.get(row.itemId);
      const p = prep.get(row.itemId);
      return [
        item ? (lang === "bm" ? item.nameBm : item.nameEn) : row.itemId,
        item?.categoryId ?? "",
        row.qty,
        ringgit(row.salesSen),
        p ? (p.medianSec / 60).toFixed(1) : "",
        item ? item.prepTargetMin : "",
      ];
    }),
  ]);
}

/** "ambatueeat-daily-2026-12-01_2026-12-07.csv". */
export function reportFileName(kind: "daily" | "dishes", range: { from: string; to: string }): string {
  return `ambatueeat-${kind}-${range.from}_${range.to}.csv`;
}
