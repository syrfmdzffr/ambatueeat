"use client";
// Admin: order history. A filter (Malaysia From/To dates, status) applied with Apply, a page of 20
// orders newest first, and a pager. Cancelled orders that were paid are flagged "Refund needed":
// their bill shares load per row, for the page on screen only. Each order id opens its invoice.
import Link from "next/link";
import { useEffect, useEffectEvent, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cx, focusRing } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import { Tag } from "@/components/ui/tag";
import type { OrderFilter, OrderPage } from "@/data/store";
import { refundDueSen } from "@/domain/invoice";
import { formatRM } from "@/domain/money";
import { formatMytDate, mytRange, mytYmd } from "@/domain/myt";
import { formatClock } from "@/domain/tracker";
import type { DiningTable, OrderStatus } from "@/domain/types";
import { orderStatusLabel, t, tableLabel, tf } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { controlClass, Field } from "./form";
import { useAdminData } from "./use-admin-data";

export const HISTORY_PAGE_SIZE = 20;
const DAY_MS = 86_400_000;
const systemNow = () => new Date();

type StatusChoice = "all" | OrderStatus;
const STATUS_CHOICES: readonly StatusChoice[] = ["all", "Served", "Cancelled", "New", "Cooking", "Ready", "PendingPayment"];

interface HistoryDraft {
  from: string;
  to: string;
  status: StatusChoice;
}

interface HistoryState {
  draft: HistoryDraft;
  applied: OrderFilter;
  page: number;
  rangeError: boolean;
}

/** The last 7 Malaysia days, `now`'s day included. */
export function defaultHistoryDraft(now: Date): HistoryDraft {
  const today = now.getTime();
  return { from: mytYmd(today - 6 * DAY_MS), to: mytYmd(today), status: "all" };
}

/** The store filter for a draft, or null when the dates are not a valid range. */
export function historyFilter(d: HistoryDraft): OrderFilter | null {
  const range = mytRange(d.from, d.to);
  if (!range) return null;
  return d.status === "all" ? range : { statuses: [d.status], ...range };
}

interface HistoryData {
  page: OrderPage;
  tables: DiningTable[];
  /** refundDueSen per order on this page (cancelled ones only). */
  refunds: Record<string, number>;
}

export function OrderHistory({ now = systemNow }: { now?: () => Date }) {
  const [lang] = useLang();
  const [state, setState] = useState<HistoryState | null>(null);
  const statusId = useId();

  // The default range needs the clock: read it after mount (the prerender reads no time).
  const init = useEffectEvent(() => {
    const draft = defaultHistoryDraft(now());
    setState({ draft, applied: historyFilter(draft)!, page: 0, rangeError: false });
  });
  useEffect(() => {
    const id = setTimeout(init, 0);
    return () => clearTimeout(id);
  }, []);

  const applied = state?.applied ?? null;
  const page = state?.page ?? 0;
  const { data, error, reload } = useAdminData<HistoryData | null>(
    async (store) => {
      if (!applied) return null;
      const [result, tables] = await Promise.all([
        store.pageOrders(applied, { offset: page * HISTORY_PAGE_SIZE, limit: HISTORY_PAGE_SIZE }),
        store.listTables(),
      ]);
      const cancelled = result.orders.filter((o) => o.status === "Cancelled");
      const shares = await Promise.all(cancelled.map((o) => store.listBillShares(o.id).catch(() => [])));
      const refunds = Object.fromEntries(cancelled.map((o, i) => [o.id, refundDueSen(o, shares[i])]));
      return { page: result, tables, refunds };
    },
    { deps: [applied, page], refreshOn: (e) => e.type === "order.changed" || e.type === "bill.changed" },
  );

  function setDraft(patch: Partial<HistoryDraft>) {
    setState((s) => (s ? { ...s, draft: { ...s.draft, ...patch } } : s));
  }

  function apply(e: FormEvent) {
    e.preventDefault();
    if (!state) return;
    const filter = historyFilter(state.draft);
    if (!filter) {
      setState({ ...state, rangeError: true });
      return;
    }
    setState({ ...state, applied: filter, page: 0, rangeError: false });
  }

  const tableName = (id: string) => {
    const table = data?.tables.find((x) => x.id === id);
    return table ? tableLabel(table, lang) : id;
  };

  const total = data?.page.total ?? 0;
  const first = page * HISTORY_PAGE_SIZE;
  const shown = data?.page.orders.length ?? 0;
  const th = "px-3 py-2.5 font-semibold";
  const cell = "px-3 py-2.5 align-middle";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <h1 className="text-[28px] leading-tight font-extrabold">{t("navHistory", lang)}</h1>

      <form
        noValidate
        onSubmit={apply}
        aria-label={t("historyFilters", lang)}
        className="flex flex-wrap items-start gap-3"
      >
        <Field
          label={t("fieldFrom", lang)}
          className="min-w-40"
        >
          {(control) => (
            <input
              {...control}
              type="date"
              value={state?.draft.from ?? ""}
              disabled={!state}
              onChange={(e) => setDraft({ from: e.target.value })}
              className={controlClass}
            />
          )}
        </Field>
        <Field label={t("fieldTo", lang)} className="min-w-40" error={state?.rangeError ? t("errDateOrder", lang) : null}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={state?.draft.to ?? ""}
              disabled={!state}
              onChange={(e) => setDraft({ to: e.target.value })}
              className={controlClass}
            />
          )}
        </Field>
        <div className="flex min-w-48 flex-col gap-1.5">
          <label htmlFor={statusId} className="text-sm font-bold">
            {t("fieldStatus", lang)}
          </label>
          <select
            id={statusId}
            value={state?.draft.status ?? "all"}
            disabled={!state}
            onChange={(e) => setDraft({ status: e.target.value as StatusChoice })}
            className={controlClass}
          >
            {STATUS_CHOICES.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? t("statusAll", lang) : orderStatusLabel(s, lang)}
              </option>
            ))}
          </select>
        </div>
        <Button type="submit" variant="dark" className="mt-6.5" disabled={!state}>
          {t("apply", lang)}
        </Button>
      </form>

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
        <div aria-busy="true" className="h-96 animate-pulse rounded-2xl bg-bg" />
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="border-b border-line text-left text-xs text-muted uppercase">
                <tr>
                  <th scope="col" className={th}>
                    {t("colOrder", lang)}
                  </th>
                  <th scope="col" className={th}>
                    {t("colDateTime", lang)}
                  </th>
                  <th scope="col" className={th}>
                    {t("colTable", lang)}
                  </th>
                  <th scope="col" className={th}>
                    {t("colStatus", lang)}
                  </th>
                  <th scope="col" className={cx(th, "text-right")}>
                    {t("colTotal", lang)}
                  </th>
                  <th scope="col" className={th}>
                    {t("colRefund", lang)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.page.orders.map((o) => {
                  const refund = data.refunds[o.id] ?? 0;
                  return (
                    <tr key={o.id} className="border-b border-line last:border-b-0">
                      <th scope="row" className={cx(cell, "text-left")}>
                        <Link
                          href={`/admin/history/${o.id}`}
                          className={cx(
                            // 44px tall, reaching into the cell's padding so the row keeps its height.
                            "-my-2.5 inline-flex min-h-11 items-center rounded font-bold underline underline-offset-2",
                            focusRing,
                          )}
                        >
                          {o.id}
                        </Link>
                      </th>
                      <td className={cx(cell, "whitespace-nowrap tabular-nums")}>
                        {formatMytDate(o.createdAt, lang)}, {formatClock(o.createdAt, lang)}
                      </td>
                      <td className={cell}>{tableName(o.tableId)}</td>
                      <td className={cell}>{orderStatusLabel(o.status, lang)}</td>
                      <td className={cx(cell, "text-right")}>
                        <Price sen={o.totalSen} />
                      </td>
                      <td className={cell}>
                        {refund > 0 ? (
                          <Tag tone="danger">{tf("refundNeededShort", lang, { amount: formatRM(refund) })}</Tag>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {shown === 0 ? <p className="p-5 text-sm text-muted">{t("noOrdersMatch", lang)}</p> : null}
          </Card>

          <nav aria-label={t("pagination", lang)} className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted tabular-nums" aria-live="polite">
              {shown > 0 ? tf("pagerRange", lang, { from: first + 1, to: first + shown, total }) : null}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                disabled={page === 0}
                onClick={() => setState((s) => (s ? { ...s, page: s.page - 1 } : s))}
              >
                {t("previous", lang)}
              </Button>
              <Button
                variant="outline"
                disabled={first + shown >= total}
                onClick={() => setState((s) => (s ? { ...s, page: s.page + 1 } : s))}
              >
                {t("next", lang)}
              </Button>
            </div>
          </nav>
        </>
      )}
    </div>
  );
}
