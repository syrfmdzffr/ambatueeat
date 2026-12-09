"use client";
// The board's black header: title, active count and average prep today, the Today/All filter, sound and language.
import { LangToggle } from "@/components/ui/lang-toggle";
import { cx } from "@/components/ui/cx";
import { formatMinSec } from "@/domain/insights";
import type { KitchenFilter } from "@/domain/kitchen";
import { t, tf, type DictKey, type Lang } from "@/i18n/dict";

export interface KitchenHeaderProps {
  lang: Lang;
  active: number;
  filter: KitchenFilter;
  onFilter(f: KitchenFilter): void;
  soundOn: boolean;
  onToggleSound(): void;
  /** The browser refused to play: the sound button asks for a tap instead. */
  soundBlocked: boolean;
  onUnblockSound(): void;
  /** Mean paid→ready over orders ready today (Malaysia day); null when none or not loaded yet. */
  avgPrepTodaySec: number | null;
}

const filters: { value: KitchenFilter; label: DictKey }[] = [
  { value: "today", label: "filterToday" },
  { value: "all", label: "filterAll" },
];

const pillClass = (on: boolean) =>
  cx(
    "min-h-11 rounded-full px-3.5 text-[13px] font-bold transition-colors",
    // The shared ink focus ring would vanish on the black header.
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand",
    on ? "bg-brand text-ink" : "bg-[#2A2A2A] text-white hover:bg-[#3A3A3A]",
  );

export function KitchenHeader({
  lang,
  active,
  filter,
  onFilter,
  soundOn,
  onToggleSound,
  soundBlocked,
  onUnblockSound,
  avgPrepTodaySec,
}: KitchenHeaderProps) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 bg-ink px-4 py-3 text-white sm:px-6">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
        <span
          aria-hidden
          className="flex size-8 items-center justify-center rounded-[9px] bg-brand font-extrabold text-ink"
        >
          A
        </span>
        <h1 className="text-2xl font-extrabold">{t("kitchenTitle", lang)}</h1>
        <span className="text-sm text-neutral-300">{tf("kitchenActive", lang, { n: active })}</span>
        <span aria-hidden className="text-sm text-neutral-300">
          ·
        </span>
        <span className="text-sm text-neutral-300">
          {tf("avgPrepToday", lang, {
            t: avgPrepTodaySec === null ? t("avgPrepNone", lang) : formatMinSec(avgPrepTodaySec),
          })}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("kitchenFilter", lang)} className="flex gap-2">
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => onFilter(f.value)}
              className={pillClass(filter === f.value)}
            >
              {t(f.label, lang)}
            </button>
          ))}
        </div>
        {soundBlocked ? (
          <button type="button" onClick={onUnblockSound} className={pillClass(true)}>
            {t("soundBlocked", lang)}
          </button>
        ) : (
          <button type="button" aria-pressed={soundOn} onClick={onToggleSound} className={pillClass(false)}>
            {t(soundOn ? "soundOn" : "soundOff", lang)}
          </button>
        )}
        {/* LangToggle's ink focus ring would vanish against the black header too. */}
        <LangToggle className="[&_button:focus-visible]:outline-brand" />
      </div>
    </header>
  );
}
