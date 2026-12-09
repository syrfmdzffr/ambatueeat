"use client";
// Today / 7 days / 30 days: toggle buttons with aria-pressed; the active one is black.
import { cx, focusRing } from "@/components/ui/cx";
import type { RangePreset } from "@/domain/insights";
import { t, type DictKey, type Lang } from "@/i18n/dict";

const PRESETS: ReadonlyArray<[RangePreset, DictKey]> = [
  ["today", "rangeToday"],
  ["7d", "range7d"],
  ["30d", "range30d"],
];

export function RangePills({
  value,
  onChange,
  lang,
}: {
  value: RangePreset;
  onChange(v: RangePreset): void;
  lang: Lang;
}) {
  return (
    <div role="group" aria-label={t("dateRange", lang)} className="flex flex-wrap gap-1.5">
      {PRESETS.map(([preset, key]) => {
        const active = preset === value;
        return (
          <button
            key={preset}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(preset)}
            className={cx(
              "min-h-11 rounded-full px-4 text-sm font-bold transition-colors",
              active ? "bg-ink text-white" : "border border-line bg-bg text-ink hover:bg-surface",
              focusRing,
            )}
          >
            {t(key, lang)}
          </button>
        );
      })}
    </div>
  );
}
