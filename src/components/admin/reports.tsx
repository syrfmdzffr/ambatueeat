"use client";
// Admin: reports (Owner only). The dashboard's numbers over chosen Malaysia dates (the last 7 days
// by default, at most 366): KPI tiles against the period of the same length just before, a per-day
// table, a per-dish table, prep per dish, and two CSV downloads built here from the same answer.
// It reloads like the dashboard (order.changed throttled to once per 5 s; demo.reset).
import { Download } from "lucide-react";
import { useEffect, useEffectEvent, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx } from "@/components/ui/cx";
import { formatMinSec, type Insights } from "@/domain/insights";
import { formatRMGrouped } from "@/domain/money";
import { formatMytDate, mytRange, mytYmd, mytYmdStart } from "@/domain/myt";
import { dailyCsv, dishesCsv, reportFileName } from "@/domain/report-csv";
import type { Item, Lang } from "@/domain/types";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { downloadText } from "@/lib/download";
import { InsightsError, InsightsSkeleton } from "./dashboard/dashboard";
import { compareLabel, itemName } from "./dashboard/format";
import { KpiTiles } from "./dashboard/kpi-tiles";
import { PrepPill } from "./dashboard/prep-list";
import { useInsights } from "./dashboard/use-insights";
import { controlClass, Field } from "./form";
import { useAdminData } from "./use-admin-data";

const DAY_MS = 86_400_000;
const systemNow = () => new Date();

interface ReportDates {
  from: string;
  to: string;
}

interface ReportsState {
  draft: ReportDates;
  applied: ReportDates;
  rangeError: boolean;
  /** Today's Malaysia date: the date pickers offer nothing later (a future day has no sales). */
  today: string;
}

/** The last 7 Malaysia days, `now`'s day included. */
export function defaultReportDates(now: Date): ReportDates {
  const today = now.getTime();
  return { from: mytYmd(today - 6 * DAY_MS), to: mytYmd(today) };
}

/** Ringgit without the "RM" (the column header says it): 128450 -> "1,284.50". */
const money = (sen: number) => formatRMGrouped(sen).replace("RM ", "");
const dayLabel = (ymd: string, lang: Lang) => formatMytDate(new Date(mytYmdStart(ymd)!).toISOString(), lang);

const th = "px-3 py-2.5 font-semibold";
const td = "px-3 py-2.5 align-middle";
const num = "text-right tabular-nums";

function ReportTable({
  caption,
  head,
  children,
}: {
  caption: string;
  head: Array<{ label: string; numeric?: boolean }>;
  children: ReactNode;
}) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="px-4 pt-4 pb-2 text-left text-base font-extrabold">{caption}</caption>
        <thead className="border-b border-line text-xs text-muted uppercase">
          <tr>
            {head.map((h) => (
              <th key={h.label} scope="col" className={cx(th, h.numeric ? "text-right" : "text-left")}>
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </Card>
  );
}

const rowClass = "border-b border-line last:border-b-0";

function ReportBody({ data, items, lang }: { data: Insights; items: Item[]; lang: Lang }) {
  const range = "preset" in data.range ? null : data.range;
  return (
    <>
      <KpiTiles insights={data} lang={lang} compareLabel={compareLabel(data, lang)} />

      {range ? (
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => downloadText(reportFileName("daily", range), dailyCsv(data, lang))}
          >
            <Download aria-hidden size={16} />
            {t("downloadDaily", lang)}
          </Button>
          <Button
            variant="outline"
            onClick={() => downloadText(reportFileName("dishes", range), dishesCsv(data, items, lang))}
          >
            <Download aria-hidden size={16} />
            {t("downloadDishes", lang)}
          </Button>
        </div>
      ) : null}

      <ReportTable
        caption={t("dailyTable", lang)}
        head={[
          { label: t("colDate", lang) },
          { label: t("colOrders", lang), numeric: true },
          { label: t("colSales", lang), numeric: true },
          { label: t("colAvgBill", lang), numeric: true },
        ]}
      >
        {data.daily.map((d) => (
          <tr key={d.ymd} className={rowClass}>
            <th scope="row" className={cx(td, "text-left font-semibold whitespace-nowrap")}>
              {dayLabel(d.ymd, lang)}
            </th>
            <td className={cx(td, num)}>{d.orders}</td>
            <td className={cx(td, num)}>{money(d.salesSen)}</td>
            <td className={cx(td, num)}>{d.avgBillSen === null ? "—" : money(d.avgBillSen)}</td>
          </tr>
        ))}
      </ReportTable>

      <ReportTable
        caption={t("dishesTable", lang)}
        head={[
          { label: t("colDish", lang) },
          { label: t("colQuantity", lang), numeric: true },
          { label: t("colSales", lang), numeric: true },
        ]}
      >
        {data.sellers.byItem.map((r) => (
          <tr key={r.itemId} className={rowClass}>
            <th scope="row" className={cx(td, "text-left font-semibold")}>
              {itemName(items, r.itemId, lang)}
            </th>
            <td className={cx(td, num)}>{r.qty}</td>
            <td className={cx(td, num)}>{money(r.salesSen)}</td>
          </tr>
        ))}
      </ReportTable>

      <ReportTable
        caption={t("prepTitle", lang)}
        head={[
          { label: t("colDish", lang) },
          { label: t("colMedian", lang), numeric: true },
          { label: t("colPrepTarget", lang), numeric: true },
          { label: t("colPrepStatus", lang) },
        ]}
      >
        {data.prep.length === 0 ? (
          <tr>
            <td colSpan={4} className={cx(td, "text-muted")}>
              {t("prepNotEnough", lang)}
            </td>
          </tr>
        ) : (
          data.prep.map((row) => (
            <tr key={row.itemId} className={rowClass}>
              <th scope="row" className={cx(td, "text-left font-semibold")}>
                {itemName(items, row.itemId, lang)}
              </th>
              <td className={cx(td, num)}>{formatMinSec(row.medianSec)}</td>
              <td className={cx(td, num)}>{formatMinSec(row.targetSec)}</td>
              <td className={td}>
                <PrepPill row={row} lang={lang} />
              </td>
            </tr>
          ))
        )}
      </ReportTable>
    </>
  );
}

export function Reports({ now = systemNow }: { now?: () => Date }) {
  const [lang] = useLang();
  const [state, setState] = useState<ReportsState | null>(null);

  // The default dates need the clock: read it after mount (the prerender reads no time).
  const init = useEffectEvent(() => {
    const dates = defaultReportDates(now());
    setState({ draft: dates, applied: dates, rangeError: false, today: dates.to });
  });
  useEffect(() => {
    const id = setTimeout(init, 0);
    return () => clearTimeout(id);
  }, []);

  const insights = useInsights(state?.applied ?? null);
  const items = useAdminData((store) => store.listItems(), {
    refreshOn: (e) => e.type === "catalog.changed" && e.kind === "menu",
  });

  function setDraft(patch: Partial<ReportDates>) {
    setState((s) => (s ? { ...s, draft: { ...s.draft, ...patch } } : s));
  }

  function run(e: FormEvent) {
    e.preventDefault();
    if (!state) return;
    if (mytRange(state.draft.from, state.draft.to) === null) {
      setState({ ...state, rangeError: true });
      return;
    }
    setState({ ...state, applied: { ...state.draft }, rangeError: false });
  }

  const error = insights.error ?? items.error;
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] leading-tight font-extrabold">{t("reportsTitle", lang)}</h1>
        <p className="text-sm text-muted">{t("descReports", lang)}</p>
      </div>

      <form noValidate onSubmit={run} aria-label={t("reportFilters", lang)} className="flex flex-wrap items-start gap-3">
        <Field label={t("fromDate", lang)} className="min-w-40">
          {(control) => (
            <input
              {...control}
              type="date"
              value={state?.draft.from ?? ""}
              max={state?.today}
              disabled={!state}
              onChange={(e) => setDraft({ from: e.target.value })}
              className={controlClass}
            />
          )}
        </Field>
        <Field
          label={t("toDate", lang)}
          className="min-w-40"
          error={state?.rangeError ? t("rangeInvalid", lang) : null}
        >
          {(control) => (
            <input
              {...control}
              type="date"
              value={state?.draft.to ?? ""}
              max={state?.today}
              disabled={!state}
              onChange={(e) => setDraft({ to: e.target.value })}
              className={controlClass}
            />
          )}
        </Field>
        <Button type="submit" variant="dark" className="mt-6.5" disabled={!state}>
          {t("runReport", lang)}
        </Button>
      </form>

      {error ? (
        <InsightsError
          error={error}
          lang={lang}
          onRetry={() => {
            void insights.reload();
            void items.reload();
          }}
        />
      ) : !insights.data || !items.data ? (
        <InsightsSkeleton />
      ) : (
        <ReportBody data={insights.data} items={items.data} lang={lang} />
      )}
    </div>
  );
}
