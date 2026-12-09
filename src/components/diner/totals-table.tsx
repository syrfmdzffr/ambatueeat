import { cx } from "@/components/ui/cx";
import { Price } from "@/components/ui/price";
import type { Totals } from "@/domain/types";
import { t, tf, type Lang } from "@/i18n/dict";

export interface TotalsTableProps {
  totals: Totals;
  lang: Lang;
  /** The applied voucher's code, shown on the discount row. */
  promoCode?: string;
}

/** Subtotal, 5% service, discount (only when there is one) and total. */
export function TotalsTable({ totals, lang, promoCode }: TotalsTableProps) {
  const rows: { label: string; sen: number; strong?: boolean }[] = [
    { label: t("subtotal", lang), sen: totals.subtotalSen },
    { label: t("serviceCharge", lang), sen: totals.serviceSen },
  ];
  if (totals.discountSen > 0)
    rows.push({
      label: promoCode ? tf("discountCode", lang, { code: promoCode }) : t("discount", lang),
      sen: -totals.discountSen,
    });
  rows.push({ label: t("total", lang), sen: totals.totalSen, strong: true });

  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{t("orderTotals", lang)}</caption>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className={cx(r.strong && "border-t border-line text-base")}>
            <th scope="row" className={cx("py-1.5 text-left", r.strong ? "font-extrabold" : "font-medium text-muted")}>
              {r.label}
            </th>
            <td className="py-1.5 text-right">
              <Price sen={r.sen} className={r.strong ? "font-extrabold" : "font-semibold"} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
