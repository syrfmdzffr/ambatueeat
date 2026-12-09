"use client";
// The admin dashboard at /admin, as in Dashboard.dc.html: a greeting, the range pills, four KPI
// tiles, the peak-hours heatmap, then best and slowest sellers, prep per dish and pairs. It
// reloads through useInsights (order.changed, throttled to once per 5 s; demo.reset).
// The clock is read from the answer (`current.until` is "now" for a preset), never in render.
import { useMemo, useState } from "react";
import { useStaff } from "@/components/staff/staff-context";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { greetingKey, type Insights, type RangePreset } from "@/domain/insights";
import { formatMytDate } from "@/domain/myt";
import { roleLabel, t, tf, type Lang } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useAdminData, type AdminLoadError } from "../use-admin-data";
import { compareLabel, mytWeekday } from "./format";
import { KpiTiles } from "./kpi-tiles";
import { PairsList } from "./pairs-list";
import { PeakHeatmap } from "./peak-heatmap";
import { PrepList } from "./prep-list";
import { RangePills } from "./range-pills";
import { SellersBars } from "./sellers-bars";
import { useInsights } from "./use-insights";

/** "Orders per hour, last 7 days" (Today shows the last 7 days too), "…last 30 days", or the dates. */
export function heatCaption(insights: Insights, lang: Lang): string {
  const r = insights.range;
  if ("preset" in r) return t(r.preset === "30d" ? "heatCaption30" : "heatCaption7", lang);
  const lastDay = new Date(Date.parse(insights.heatmapWindow.until) - 1).toISOString();
  return tf("heatCaptionRange", lang, {
    from: formatMytDate(insights.heatmapWindow.since, lang),
    to: formatMytDate(lastDay, lang),
  });
}

/** The failed / not-allowed card shared by the dashboard and reports. */
export function InsightsError({ error, onRetry, lang }: { error: AdminLoadError; onRetry(): void; lang: Lang }) {
  const staff = useStaff();
  const role = staff.staff?.role;
  return (
    <Card className="flex flex-col items-start gap-3 p-5">
      <p role="alert" className="font-semibold">
        {error === "denied"
          ? role
            ? tf("notAllowed", lang, { role: roleLabel(role, lang) })
            : t("errForbidden", lang)
          : t("insightsFailed", lang)}
      </p>
      {error === "failed" ? (
        <Button variant="outline" onClick={onRetry}>
          {t("retry", lang)}
        </Button>
      ) : null}
    </Card>
  );
}

export function InsightsSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-2xl bg-surface" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-2xl bg-surface" />
    </div>
  );
}

export function Dashboard() {
  const [lang] = useLang();
  const staff = useStaff();
  const [preset, setPreset] = useState<RangePreset>("today");
  const range = useMemo(() => ({ preset }), [preset]);
  const insights = useInsights(range);
  const items = useAdminData((store) => store.listItems(), {
    refreshOn: (e) => e.type === "catalog.changed" && e.kind === "menu",
  });
  const data = insights.data;
  const name = staff.staff?.name ?? "";
  const nowIso = data?.current.until ?? null;

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[26px] leading-tight font-extrabold">
            {nowIso ? tf(greetingKey(new Date(nowIso)), lang, { name }) : t("navDashboard", lang)}
          </h1>
          <p className="min-h-5 text-sm text-muted">
            {nowIso ? mytWeekday(nowIso, lang, "long") : null}
            {nowIso && staff.demo ? " · " : null}
            {staff.demo ? t("demoData", lang) : null}
          </p>
        </div>
        <RangePills value={preset} onChange={setPreset} lang={lang} />
      </header>

      {insights.error || items.error ? (
        <InsightsError
          error={insights.error ?? items.error!}
          lang={lang}
          onRetry={() => {
            void insights.reload();
            void items.reload();
          }}
        />
      ) : !data || !items.data ? (
        <InsightsSkeleton />
      ) : (
        <>
          <KpiTiles insights={data} lang={lang} compareLabel={compareLabel(data, lang)} />
          <PeakHeatmap heatmap={data.heatmap} lang={lang} caption={heatCaption(data, lang)} />
          <div className="grid gap-3.5 lg:grid-cols-3">
            <SellersBars best={data.sellers.best} slowest={data.sellers.slowest} items={items.data} lang={lang} />
            <PrepList rows={data.prep} items={items.data} lang={lang} />
            <PairsList pairs={data.pairs} items={items.data} lang={lang} />
          </div>
        </>
      )}
    </div>
  );
}
