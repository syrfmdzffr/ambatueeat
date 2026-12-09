"use client";
// The My order tab: one card per order of this table's session, newest first, with where it is
// (Paid → Received → Cooking → Ready → Served) and when it should be ready. Updates arrive live:
// the shell refreshes on order.changed.
import Link from "next/link";
import { useId } from "react";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { estimateReadyAt, formatClock, trackerSteps } from "@/domain/tracker";
import type { DiningTable, Item, Order } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { tableLabel, useDiner } from "./diner-context";
import { itemName } from "./item-card";
import { STEP_LABEL, TrackerSteps } from "./tracker-steps";

export function OrderScreen() {
  const { orders, items, table, tableToken } = useDiner();
  const [lang] = useLang();
  return (
    <div className="flex flex-1 flex-col gap-4 px-5 pt-1 pb-6">
      <h1 className="text-[22px] leading-tight font-extrabold">{t("navMyOrder", lang)}</h1>
      {orders.length === 0 ? (
        <p className="rounded-xl border border-line bg-surface px-4 py-6 text-center text-sm text-muted">
          {t("noOrdersYet", lang)}
        </p>
      ) : (
        orders.map((order) => (
          <OrderCard key={order.id} order={order} items={items} table={table} tableToken={tableToken} lang={lang} />
        ))
      )}
    </div>
  );
}

interface OrderCardProps {
  order: Order;
  items: Item[];
  table: DiningTable;
  tableToken: string;
  lang: Lang;
}

function OrderCard({ order, items, table, tableToken, lang }: OrderCardProps) {
  const headingId = useId();
  const heading = tf("orderHeading", lang, { id: order.id, table: tableLabel(table, lang) });
  const steps = trackerSteps(order);
  const now = steps.find((s) => s.state === "now");
  const readyAt = order.status === "New" || order.status === "Cooking" ? estimateReadyAt(order, items) : null;
  const itemsById = new Map(items.map((i) => [i.id, i]));

  let headline: string;
  if (order.status === "PendingPayment") headline = t("awaitingPayment", lang);
  else if (order.status === "Cancelled") headline = t("orderCancelled", lang);
  else headline = t(now ? STEP_LABEL[now.key] : "statusServed", lang);

  return (
    <Card aria-labelledby={headingId} role="article" className="flex flex-col gap-4 px-[18px] py-4">
      <div>
        <p id={headingId} className="text-xs font-bold text-muted">
          {heading}
        </p>
        <h2 className="mt-0.5 text-xl leading-tight font-extrabold">{headline}</h2>
        {readyAt ? (
          <p className="mt-1 text-[13px] text-muted">{tf("readyAround", lang, { time: formatClock(readyAt, lang) })}</p>
        ) : null}
      </div>

      {steps.length > 0 ? <TrackerSteps steps={steps} lang={lang} /> : null}

      <ul className="flex flex-col gap-1 border-t border-chip pt-3 text-sm">
        {order.items.map((line, i) => {
          const item = itemsById.get(line.itemId);
          return (
            <li key={`${line.itemId}-${line.participantId ?? ""}-${i}`}>
              {line.qty}× {item ? itemName(item, lang) : line.itemId}
            </li>
          );
        })}
      </ul>

      {order.status === "PendingPayment" ? (
        <Link href={`/t/${tableToken}/bill`} className={buttonClass({ variant: "primary", size: "lg", className: "w-full font-extrabold" })}>
          {t("goToBill", lang)}
        </Link>
      ) : null}
    </Card>
  );
}
