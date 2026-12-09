"use client";
// The peak-hours heatmap as a real table: Malaysia weekdays down, hours across. Each cell is
// shaded by heatLevel and carries its count as text (sr-only, and in the title on hover), so the
// shade is never the only way to read it. Scrolls sideways on narrow screens.
import { useId } from "react";
import { cx, focusRing } from "@/components/ui/cx";
import { heatLevel, heatmapHours, type Heatmap } from "@/domain/insights";
import { t, tf, type Lang } from "@/i18n/dict";
import { hourLabel, weekdayNames } from "./format";

/** #F7F7F7, #FFF4CC, #FFE08A, #FFC72C, #111111 (white text), as in the mockup. */
const LEVEL_CLASS = [
  "bg-[#F7F7F7] text-ink",
  "bg-brand-50 text-ink",
  "bg-brand-100 text-ink",
  "bg-brand text-ink",
  "bg-ink text-white",
] as const;

export function PeakHeatmap({ heatmap, lang, caption }: { heatmap: Heatmap; lang: Lang; caption: string }) {
  const titleId = useId();
  const hours = heatmapHours(heatmap);
  const max = Math.max(0, ...heatmap.flat());
  const days = weekdayNames(lang);

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-2xl border border-line bg-bg p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={titleId} className="text-base font-extrabold">
          {t("heatTitle", lang)}
        </h2>
        <p className="text-xs text-muted">{caption}</p>
      </div>
      <div role="region" aria-label={caption} tabIndex={0} className={cx("overflow-x-auto rounded-lg", focusRing)}>
        <table className="w-full min-w-[560px] border-separate border-spacing-1 text-[11px]">
          <caption className="sr-only">
            {t("heatTitle", lang)} {caption}
          </caption>
          <thead>
            <tr>
              <td className="w-11" />
              {hours.map((h) => (
                <th key={h} scope="col" className="font-semibold text-muted">
                  {hourLabel(h)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {days.map((day, d) => (
              <tr key={day}>
                <th scope="row" className="pr-1 text-left font-bold text-muted">
                  {day}
                </th>
                {hours.map((h) => {
                  const n = heatmap[d][h];
                  const label = tf("heatCell", lang, { day, hour: hourLabel(h), n });
                  return (
                    <td
                      key={h}
                      title={label}
                      className={cx("h-6.5 min-w-9 rounded-[5px] text-center", LEVEL_CLASS[heatLevel(n, max)])}
                    >
                      <span className="sr-only">{n}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span aria-hidden>{t("heatFewer", lang)}</span>
        <span aria-hidden className="flex gap-1">
          {LEVEL_CLASS.map((c) => (
            <span key={c} className={cx("size-4 rounded-[4px] border border-line", c)} />
          ))}
        </span>
        <span aria-hidden>{t("heatMore", lang)}</span>
        <span className="sr-only">{t("heatLegend", lang)}</span>
      </div>
    </section>
  );
}
