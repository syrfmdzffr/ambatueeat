"use client";
// Admin: live orders. Every active order, in four sections (Waiting for payment, New, Cooking,
// Ready), each with its age, dishes and total, the kitchen's next step, Cancel (PendingPayment and
// New) and, with `history`, a link to the invoice. Waiting orders show how many shares are paid.
// A move another screen already made (BAD_TRANSITION) just refreshes, as on the kitchen board.
import { FileText } from "lucide-react";
import Link from "next/link";
import { useId, useMemo, useState, type ReactNode } from "react";
import { CancelOrderDialog } from "@/components/kitchen/cancel-order-dialog";
import { useKitchenActions } from "@/components/kitchen/use-kitchen-actions";
import { useNow } from "@/components/kitchen/use-now";
import { useStaff } from "@/components/staff/staff-context";
import { Button, buttonClass, type ButtonVariant } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Price } from "@/components/ui/price";
import { formatElapsed, kitchenLines } from "@/domain/kitchen";
import { ACTIVE_ORDER_STATUSES, nextKitchenStatus } from "@/domain/order-status";
import type { BillShare, DiningTable, Item, Lang, Order, OrderStatus } from "@/domain/types";
import { columnCount, orderStatusLabel, t, tableLabel, tf, type DictKey } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useAdminData } from "./use-admin-data";

const systemNow = () => new Date();

interface LiveData {
  orders: Order[];
  tables: DiningTable[];
  items: Item[];
  /** Bill shares of the PendingPayment orders. */
  shares: Record<string, BillShare[]>;
}

const NEXT_ACTION: Partial<Record<OrderStatus, { label: DictKey; variant: ButtonVariant }>> = {
  New: { label: "startCooking", variant: "dark" },
  Cooking: { label: "markReady", variant: "primary" },
  Ready: { label: "markServed", variant: "outline" },
};

/** "2× Nasi Lemak Ayam, 2× Teh Tarik": the kitchen's merged lines. */
export function itemsSummary(order: Order, items: Item[], lang: Lang): string {
  return kitchenLines(order, items, lang)
    .map((l) => `${l.qty}× ${l.name}`)
    .join(", ");
}

export function LiveOrders({ now = systemNow }: { now?: () => Date }) {
  const [lang] = useLang();
  const staff = useStaff();
  const current = useNow(now, 1000);
  const { data, error, reload } = useAdminData<LiveData>(
    async (store) => {
      const [orders, tables, items] = await Promise.all([
        store.listOrders({ statuses: [...ACTIVE_ORDER_STATUSES] }),
        store.listTables(),
        store.listItems(),
      ]);
      const pending = orders.filter((o) => o.status === "PendingPayment");
      const shares = await Promise.all(pending.map((o) => store.listBillShares(o.id).catch(() => [] as BillShare[])));
      return { orders, tables, items, shares: Object.fromEntries(pending.map((o, i) => [o.id, shares[i]])) };
    },
    {
      refreshOn: (e) =>
        e.type === "order.changed" || e.type === "bill.changed" || (e.type === "catalog.changed" && e.kind !== "staff"),
    },
  );
  const actions = useKitchenActions(reload);
  const [cancelling, setCancelling] = useState<Order | null>(null);
  const showInvoice = staff.can("history");

  const sections = useMemo(() => {
    const orders = data?.orders ?? [];
    return ACTIVE_ORDER_STATUSES.map((status) => ({
      status,
      // Oldest first: the one waiting longest is on top.
      orders: orders
        .filter((o) => o.status === status)
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    }));
  }, [data]);

  const tableName = (id: string) => {
    const table = data?.tables.find((x) => x.id === id);
    return table ? tableLabel(table, lang) : id;
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <h1 className="text-[28px] leading-tight font-extrabold">{t("navLiveOrders", lang)}</h1>

      {actions.error ? (
        <p role="alert" className="flex items-center justify-between gap-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
          {t("genericError", lang)}
          <Button variant="ghost" onClick={actions.dismissError}>
            {t("dismiss", lang)}
          </Button>
        </p>
      ) : null}

      {error ? (
        <Card className="flex flex-col items-start gap-3 p-5">
          <p role="alert" className="font-semibold">
            {error === "denied" ? t("errForbidden", lang) : t("loadFailed", lang)}
          </p>
          {error === "failed" ? (
            <Button variant="outline" onClick={() => void reload()}>
              {t("retry", lang)}
            </Button>
          ) : null}
        </Card>
      ) : !data ? (
        <div aria-busy="true" className="h-64 animate-pulse rounded-2xl bg-bg" />
      ) : (
        sections.map(({ status, orders }) => (
          <Section key={status} title={orderStatusLabel(status, lang)} count={columnCount(orders.length, lang)}>
            {orders.length === 0 ? (
              <p className="text-sm text-muted">{t("kitchenEmpty", lang)}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {orders.map((order) => (
                  <li key={order.id}>
                    <OrderRow
                      order={order}
                      table={tableName(order.tableId)}
                      age={current ? formatElapsed((current.getTime() - Date.parse(order.createdAt)) / 1000) : null}
                      summary={itemsSummary(order, data.items, lang)}
                      shares={data.shares[order.id]}
                      lang={lang}
                      busy={actions.pending.has(order.id)}
                      showInvoice={showInvoice}
                      onAdvance={() => void actions.advance(order)}
                      onCancel={() => setCancelling(order)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        ))
      )}

      {cancelling ? (
        <CancelOrderDialog
          order={cancelling}
          tableName={tableName(cancelling.tableId)}
          lang={lang}
          body={cancelling.status === "PendingPayment" ? t("cancelBodyPending", lang) : undefined}
          onConfirm={async () => {
            await actions.cancel(cancelling);
            setCancelling(null);
          }}
          onKeep={() => setCancelling(null)}
        />
      ) : null}
    </div>
  );
}

function Section({ title, count, children }: { title: string; count: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <h2 id={id} className="text-lg font-extrabold">
          {title}
        </h2>
        <span className="text-sm text-muted">{count}</span>
      </div>
      {children}
    </section>
  );
}

interface OrderRowProps {
  order: Order;
  table: string;
  age: string | null;
  summary: string;
  shares: BillShare[] | undefined;
  lang: Lang;
  busy: boolean;
  showInvoice: boolean;
  onAdvance(): void;
  onCancel(): void;
}

function OrderRow({ order, table, age, summary, shares, lang, busy, showInvoice, onAdvance, onCancel }: OrderRowProps) {
  const headingId = useId();
  const next = nextKitchenStatus(order.status);
  const action = NEXT_ACTION[order.status];
  const cancellable = order.status === "PendingPayment" || order.status === "New";
  const paidShares = shares?.filter((s) => s.paidAt !== null).length ?? 0;
  return (
    <article
      aria-labelledby={headingId}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-bg p-4"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 id={headingId} className="font-extrabold">
          {order.id} · {table}
        </h3>
        <p className="text-sm">{summary}</p>
        <p className="flex flex-wrap gap-x-3 text-sm text-muted">
          {age ? (
            <span>
              {t("orderAge", lang)} <span className="font-semibold text-ink tabular-nums">{age}</span>
            </span>
          ) : null}
          {order.status === "PendingPayment" ? (
            <span className="font-semibold text-ink">
              {shares && shares.length > 0 ? tf("sharesPaid", lang, { paid: paidShares, n: shares.length }) : t("notPaid", lang)}
            </span>
          ) : null}
        </p>
      </div>
      <Price sen={order.totalSen} />
      <div className="flex flex-wrap gap-2">
        {showInvoice ? (
          <Link
            href={`/admin/history/${order.id}`}
            aria-label={tf("invoiceFor", lang, { id: order.id })}
            className={buttonClass({ variant: "ghost" })}
          >
            <FileText aria-hidden size={16} />
            {t("invoice", lang)}
          </Link>
        ) : null}
        {cancellable ? (
          <Button variant="outline" disabled={busy} onClick={onCancel}>
            {t("cancelOrder", lang)}
          </Button>
        ) : null}
        {next && action ? (
          <Button variant={action.variant} disabled={busy} aria-busy={busy} onClick={onAdvance}>
            {t(action.label, lang)}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
