import type { Totals } from "./types";

/** Service charge, as a percent of the subtotal. */
export const SERVICE_CHARGE_PERCENT = 5;

/**
 * Works out an order's totals in integer sen.
 * Service is 5% of the subtotal; a promo is percent off the subtotal.
 * Each part is rounded to the nearest sen; the total never goes below 0.
 */
export function calcTotals(
  lines: { qty: number; unitPriceSen: number }[],
  promoPercent: number | null,
): Totals {
  const subtotalSen = lines.reduce((sum, l) => sum + l.qty * l.unitPriceSen, 0);
  const serviceSen = Math.round((subtotalSen * SERVICE_CHARGE_PERCENT) / 100);
  const discountSen = promoPercent ? Math.round((subtotalSen * promoPercent) / 100) : 0;
  const totalSen = Math.max(0, subtotalSen + serviceSen - discountSen);
  return { subtotalSen, serviceSen, discountSen, totalSen };
}
