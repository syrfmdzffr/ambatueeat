"use client";
// Admin: one order's invoice. Header (AmbatueEat, Invoice A-041, Malaysia date and time, table,
// status), the lines with who added them, the totals with the promo, the payments per bill share,
// and a refund notice when a cancelled order had been paid. Print shows only the invoice card.
import { Printer } from "lucide-react";
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import { Tag } from "@/components/ui/tag";
import { isStoreError } from "@/data/store";
import { invoiceLines, invoicePayments, refundDueSen } from "@/domain/invoice";
import { formatRM } from "@/domain/money";
import { formatMytDate } from "@/domain/myt";
import { formatClock } from "@/domain/tracker";
import type { BillShare, DiningTable, Item, Order, Participant, Promotion } from "@/domain/types";
import { orderStatusLabel, t, tableLabel, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { useBreadcrumbExtra } from "./admin-top-bar";
import { useAdminData } from "./use-admin-data";

type InvoiceData =
  | { order: null }
  | {
      order: Order;
      items: Item[];
      table: DiningTable | null;
      shares: BillShare[];
      participants: Participant[];
      promo: Promotion | null;
    };

export function Invoice({ orderId }: { orderId: string }) {
  const [lang] = useLang();
  useBreadcrumbExtra(orderId);
  const { data, error, reload } = useAdminData<InvoiceData>(
    async (store) => {
      const order = await store.getOrder(orderId);
      if (!order) return { order: null };
      const [items, tables, shares, participants, promotions] = await Promise.all([
        store.listItems(),
        store.listTables(),
        store.listBillShares(order.id),
        order.sessionId
          ? store.getSession(order.sessionId).then(
              (v) => v.participants,
              () => [] as Participant[],
            )
          : Promise.resolve([] as Participant[]),
        // Without the promotions permission the code is left out; the discount still shows.
        store.listPromotions().catch((e: unknown) => {
          if (isStoreError(e, "FORBIDDEN")) return [] as Promotion[];
          throw e;
        }),
      ]);
      return {
        order,
        items,
        table: tables.find((x) => x.id === order.tableId) ?? null,
        shares,
        participants,
        promo: promotions.find((p) => p.id === order.promoId) ?? null,
      };
    },
    {
      deps: [orderId],
      refreshOn: (e) =>
        (e.type === "order.changed" && e.order.id === orderId) || (e.type === "bill.changed" && e.orderId === orderId),
    },
  );

  if (error) {
    return (
      <Card className="mx-auto flex w-full max-w-3xl flex-col items-start gap-3 p-5">
        <p role="alert" className="font-semibold">
          {error === "denied" ? t("errForbidden", lang) : t("loadFailed", lang)}
        </p>
        {error === "failed" ? (
          <Button variant="outline" onClick={() => void reload()}>
            {t("retry", lang)}
          </Button>
        ) : null}
      </Card>
    );
  }
  if (!data) return <div aria-busy="true" className="mx-auto h-96 w-full max-w-3xl animate-pulse rounded-2xl bg-bg" />;
  if (!data.order) {
    return (
      <Card className="mx-auto flex w-full max-w-3xl flex-col items-start gap-3 p-6">
        <h1 className="text-[22px] font-extrabold">{t("orderNotFound", lang)}</h1>
        <p className="text-muted">{t("orderNotFoundBody", lang)}</p>
        <Link href="/admin/history" className={buttonClass({ variant: "outline" })}>
          {t("backToHistory", lang)}
        </Link>
      </Card>
    );
  }

  const { order, items, table, shares, participants, promo } = data;
  const lines = invoiceLines(order, items, participants, lang);
  const payments = invoicePayments(shares, participants, t("unknownDiner", lang));
  const refund = refundDueSen(order, shares);
  const th = "px-3 py-2 font-semibold";
  const cell = "px-3 py-2.5 align-top";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 print:max-w-none">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href="/admin/history" className={buttonClass({ variant: "ghost" })}>
          {t("backToHistory", lang)}
        </Link>
        <Button variant="primary" onClick={() => window.print()}>
          <Printer aria-hidden size={18} />
          {t("printInvoice", lang)}
        </Button>
      </div>

      <Card className="flex flex-col gap-6 p-6 print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-sm font-extrabold">AmbatueEat</p>
            <h1 className="text-[28px] leading-tight font-extrabold">{tf("invoiceFor", lang, { id: order.id })}</h1>
            <p className="text-sm text-muted">
              {formatMytDate(order.createdAt, lang)}, {formatClock(order.createdAt, lang)} ·{" "}
              {table ? tableLabel(table, lang) : order.tableId}
            </p>
          </div>
          <Tag tone={order.status === "Cancelled" ? "danger" : "neutral"} className="text-sm">
            {orderStatusLabel(order.status, lang)}
          </Tag>
        </header>

        {refund > 0 ? (
          <p role="note" className="rounded-xl border-[1.5px] border-ink bg-brand-50 px-4 py-3 text-sm font-bold">
            {tf("refundBanner", lang, { amount: formatRM(refund) })}
          </p>
        ) : null}

        <table className="w-full border-collapse text-sm">
          <thead className="border-b border-line text-left text-xs text-muted uppercase">
            <tr>
              <th scope="col" className={th}>
                {t("colQty", lang)}
              </th>
              <th scope="col" className={th}>
                {t("colItem", lang)}
              </th>
              <th scope="col" className={cx(th, "text-right")}>
                {t("colUnitPrice", lang)}
              </th>
              <th scope="col" className={cx(th, "text-right")}>
                {t("colAmount", lang)}
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => (
              <tr key={`${line.itemId}-${i}`} className="border-b border-line last:border-b-0">
                <td className={cx(cell, "tabular-nums")}>{line.qty}×</td>
                <td className={cell}>
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold">{line.name}</span>
                    {line.remarks ? <span className="text-xs text-muted">{line.remarks}</span> : null}
                    {line.addedBy ? (
                      <span className="text-xs text-muted">{tf("addedBy", lang, { name: line.addedBy })}</span>
                    ) : null}
                  </span>
                </td>
                <td className={cx(cell, "text-right tabular-nums")}>{formatRM(line.unitPriceSen)}</td>
                <td className={cx(cell, "text-right")}>
                  <Price sen={line.lineSen} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="ml-auto flex w-full max-w-xs flex-col gap-1.5 text-sm">
          <TotalRow label={t("subtotal", lang)}>
            <Price sen={order.subtotalSen} className="font-semibold" />
          </TotalRow>
          <TotalRow label={t("serviceCharge", lang)}>
            <Price sen={order.serviceSen} className="font-semibold" />
          </TotalRow>
          {order.discountSen > 0 || order.promoId ? (
            <TotalRow
              label={promo ? tf("discountPromo", lang, { code: promo.code, percent: promo.percent }) : t("discount", lang)}
            >
              <span className="font-semibold tabular-nums">−{formatRM(order.discountSen)}</span>
            </TotalRow>
          ) : null}
          <TotalRow label={t("total", lang)} strong>
            <Price sen={order.totalSen} className="text-base" />
          </TotalRow>
        </dl>

        <PaymentsSection title={t("payments", lang)}>
          {payments.length > 0 ? (
            <ul className="flex flex-col divide-y divide-line text-sm">
              {payments.map((p) => (
                <li key={p.shareId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="font-semibold">{p.name}</span>
                  <span className="flex items-center gap-3">
                    <Price sen={p.amountSen} />
                    {p.paidAt ? (
                      <span className="flex items-center gap-1.5">
                        <Tag tone="brand">{t("paid", lang)}</Tag>
                        <span className="text-muted tabular-nums">{formatClock(p.paidAt, lang)}</span>
                      </span>
                    ) : (
                      <Tag tone="danger">{t("unpaid", lang)}</Tag>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : order.paidAt ? (
            <p className="text-sm">{tf("paidInFullAt", lang, { time: formatClock(order.paidAt, lang) })}</p>
          ) : (
            <p className="text-sm">{t("notPaid", lang)}</p>
          )}
        </PaymentsSection>
      </Card>
    </div>
  );
}

function TotalRow({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={cx("flex items-baseline justify-between gap-4", strong && "border-t border-line pt-2 text-base font-extrabold")}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function PaymentsSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="text-base font-extrabold">
        {title}
      </h2>
      {children}
    </section>
  );
}
