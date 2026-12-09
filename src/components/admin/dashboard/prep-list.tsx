"use client";
// Prep time per dish: the median paid -> ready of each dish that paces its orders, against its
// target. The pill says its status in words ("On target", "+3m 10s over", "+8m 20s late"), and is
// tinted as well. The dashboard shows the five furthest over.
import { useId } from "react";
import { cx } from "@/components/ui/cx";
import { formatMinSec, type PrepRow, type PrepTone } from "@/domain/insights";
import type { Item } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";
import { itemName } from "./format";

export const DASHBOARD_PREP_ROWS = 5;

const TONE_CLASS: Record<PrepTone, string> = {
  ok: "bg-chip text-ink",
  warn: "bg-brand-50 text-ink",
  late: "bg-[#FEE2E2] text-[#991B1B]",
};

/** "On target", "+3m 10s over" or "+8m 20s late". */
export function prepStatusText(row: PrepRow, lang: Lang): string {
  if (row.tone === "ok") return t("prepOnTarget", lang);
  const over = formatMinSec(row.medianSec - row.targetSec);
  return tf(row.tone === "warn" ? "prepOver" : "prepLate", lang, { t: over });
}

export function PrepPill({ row, lang }: { row: PrepRow; lang: Lang }) {
  return (
    <span className={cx("shrink-0 rounded-md px-2 py-0.5 text-[13px] font-extrabold", TONE_CLASS[row.tone])}>
      {prepStatusText(row, lang)}
    </span>
  );
}

export function PrepList({ rows, items, lang }: { rows: PrepRow[]; items: Item[]; lang: Lang }) {
  const titleId = useId();
  const shown = rows.slice(0, DASHBOARD_PREP_ROWS);
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 rounded-2xl border border-line bg-bg p-4 sm:p-5">
      <h2 id={titleId} className="text-base font-extrabold">
        {t("prepTitle", lang)}
      </h2>
      {shown.length === 0 ? (
        <p className="text-sm text-muted">{t("prepNotEnough", lang)}</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((row) => (
            <li
              key={row.itemId}
              className="flex items-center justify-between gap-3 border-b border-chip py-2 text-[13px] last:border-b-0"
            >
              <span className="flex min-w-0 flex-col">
                <span className="font-semibold">{itemName(items, row.itemId, lang)}</span>
                <span className="text-xs text-muted tabular-nums">
                  {formatMinSec(row.medianSec)} · {tf("prepTarget", lang, { t: formatMinSec(row.targetSec) })}
                </span>
              </span>
              <PrepPill row={row} lang={lang} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted">{t("prepNote", lang)}</p>
    </section>
  );
}
