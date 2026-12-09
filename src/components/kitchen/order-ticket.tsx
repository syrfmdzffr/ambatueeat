"use client";
// One order on the kitchen board: table, timer, id and paid (or cooked-in) time, the dishes merged
// per dish, the remarks, and the one big button that moves the order on.
import { useId } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import {
  formatElapsed,
  kitchenLines,
  kitchenTimer,
  type KitchenColumn,
  type TimerTone,
} from "@/domain/kitchen";
import { formatClock } from "@/domain/tracker";
import type { Item, Order } from "@/domain/types";
import { t, tf, type DictKey, type Lang } from "@/i18n/dict";

export interface OrderTicketProps {
  order: Order;
  column: KitchenColumn;
  tableName: string;
  items: Item[];
  now: Date;
  lang: Lang;
  busy: boolean;
  onAdvance(): void;
  /** New tickets only: asks to cancel the order. */
  onCancel?(): void;
}

const bar: Record<TimerTone, string> = { ok: "bg-ink", warn: "bg-brand", late: "bg-red-600" };
const pill: Record<TimerTone, string> = {
  ok: "bg-chip text-ink",
  warn: "bg-brand-50 text-ink",
  late: "bg-red-50 text-red-800",
};

const actions: Record<KitchenColumn, { label: DictKey; variant: ButtonVariant }> = {
  New: { label: "startCooking", variant: "dark" },
  Cooking: { label: "markReady", variant: "primary" },
  Ready: { label: "markServed", variant: "outline" },
};

export function OrderTicket({
  order,
  column,
  tableName,
  items,
  now,
  lang,
  busy,
  onAdvance,
  onCancel,
}: OrderTicketProps) {
  const titleId = useId();
  const timer = kitchenTimer(order, items, now);
  const elapsed = formatElapsed(timer.elapsedSec);
  const lines = kitchenLines(order, items, lang);
  const notes = lines.flatMap((l) => l.notes.map((n) => ({ key: `${l.itemId}:${n.remarks}`, line: l, note: n })));
  const targetMin = Math.round(timer.targetSec / 60);
  const meta =
    timer.cookedInSec !== null
      ? tf("cookedIn", lang, { time: formatElapsed(timer.cookedInSec) })
      : order.paidAt
        ? tf("paidAtTime", lang, { time: formatClock(order.paidAt, lang) })
        : null;
  const action = actions[column];

  return (
    <article
      aria-labelledby={titleId}
      data-tone={timer.tone}
      className="flex flex-col overflow-hidden rounded-[14px] border border-line bg-bg"
    >
      <div aria-hidden className={cx("h-[5px]", bar[timer.tone])} />
      <div className="flex flex-col gap-2 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h3 id={titleId} className="text-[17px] font-extrabold">
            {tableName}
          </h3>
          <span
            aria-label={tf(column === "Ready" ? "timerWaiting" : "timerSincePaid", lang, { time: elapsed })}
            className={cx("rounded-lg px-2.5 py-0.5 text-[15px] font-extrabold tabular-nums", pill[timer.tone])}
          >
            {elapsed}
          </span>
        </div>
        <p className="text-xs text-muted">{meta ? `#${order.id} · ${meta}` : `#${order.id}`}</p>
        {column !== "Ready" && timer.tone !== "ok" ? (
          <p className={cx("text-xs font-bold", timer.tone === "late" ? "text-red-800" : "text-ink")}>
            {tf(timer.tone === "late" ? "overTarget" : "nearTarget", lang, { min: targetMin })}
          </p>
        ) : null}
        <ul className="flex flex-col gap-0.5">
          {lines.map((l) => (
            <li key={l.itemId} className="text-[15px] leading-snug">
              {`${l.qty}× ${l.name}`}
            </li>
          ))}
        </ul>
        {notes.length > 0 ? (
          <ul className="flex flex-col gap-0.5 rounded-lg bg-brand-50 px-2.5 py-1.5 text-[13px]">
            {notes.map(({ key, line, note }) => (
              <li key={key}>{`${line.name}: ${note.qty}× ${note.remarks}`}</li>
            ))}
          </ul>
        ) : null}
        <Button
          size="lg"
          variant={action.variant}
          className="w-full font-extrabold"
          disabled={busy}
          aria-busy={busy}
          onClick={onAdvance}
        >
          {t(action.label, lang)}
        </Button>
        {onCancel ? (
          <Button variant="ghost" className="w-full" disabled={busy} onClick={onCancel}>
            {t("cancelOrder", lang)}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
