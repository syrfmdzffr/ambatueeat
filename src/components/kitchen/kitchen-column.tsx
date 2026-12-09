"use client";
// One board column: a region named by its title, a count, and its tickets, scrolling on its own.
import { useId, type ReactNode } from "react";
import { cx } from "@/components/ui/cx";
import type { KitchenColumn as Column } from "@/domain/kitchen";
import { columnCount, t, type DictKey, type Lang } from "@/i18n/dict";

const titles: Record<Column, DictKey> = { New: "statusNew", Cooking: "statusCooking", Ready: "colReady" };
const dots: Record<Column, string> = { New: "bg-ink", Cooking: "bg-brand", Ready: "bg-green-600" };

export interface KitchenColumnProps {
  column: Column;
  count: number;
  lang: Lang;
  children?: ReactNode;
}

export function KitchenColumn({ column, count, lang, children }: KitchenColumnProps) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="relative flex min-h-0 flex-col gap-3 rounded-[18px] border border-line bg-surface p-3.5"
    >
      <h2 className="flex items-center justify-between text-base font-extrabold">
        <span className="flex items-center gap-2">
          <span aria-hidden className={cx("size-2.5 rounded-full", dots[column])} />
          <span id={titleId}>{t(titles[column], lang)}</span>
        </span>
        <span
          aria-hidden
          className="flex h-6.5 min-w-6.5 items-center justify-center rounded-full bg-ink px-2 text-[13px] text-white"
        >
          {count}
        </span>
        <span className="sr-only"> {columnCount(count, lang)}</span>
      </h2>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {count === 0 ? <p className="py-6 text-center text-sm text-muted">{t("kitchenEmpty", lang)}</p> : children}
      </div>
    </section>
  );
}
