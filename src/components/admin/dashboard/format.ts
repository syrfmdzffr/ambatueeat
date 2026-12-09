// Small display helpers shared by the dashboard and reports.
import type { Insights } from "@/domain/insights";
import type { Item, Lang } from "@/domain/types";
import { t, tf } from "@/i18n/dict";

/** The item's name in `lang`; the id itself for an unknown item. */
export function itemName(items: readonly Item[], id: string, lang: Lang): string {
  const item = items.find((i) => i.id === id);
  if (!item) return id;
  return lang === "bm" ? item.nameBm : item.nameEn;
}

/** The Malaysia weekday of `iso`: "Wed" / "Wednesday" (BM: "Rab" / "Rabu"). */
export function mytWeekday(iso: string, lang: Lang, width: "short" | "long"): string {
  return new Intl.DateTimeFormat(lang === "bm" ? "ms-MY" : "en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    weekday: width,
  }).format(new Date(iso));
}

/** Monday 7 Dec 2026, noon in Kuala Lumpur: weekday names Mon..Sun count on from here. */
const A_MONDAY_MS = Date.UTC(2026, 11, 7, 4);
const DAY_MS = 86_400_000;

/** Short weekday names, Monday first, as the heatmap's rows. */
export function weekdayNames(lang: Lang): string[] {
  return Array.from({ length: 7 }, (_, i) => mytWeekday(new Date(A_MONDAY_MS + i * DAY_MS).toISOString(), lang, "short"));
}

/** 0 -> "12a", 11 -> "11a", 12 -> "12p", 19 -> "7p". */
export function hourLabel(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}${hour < 12 ? "a" : "p"}`;
}

/** "vs last Wed" for Today, "vs previous period" otherwise. */
export function compareLabel(insights: Insights, lang: Lang): string {
  return insights.compare === "sameWeekdayLastWeek"
    ? tf("vsLastWeekday", lang, { day: mytWeekday(insights.previous.since, lang, "short") })
    : t("vsPrevious", lang);
}
