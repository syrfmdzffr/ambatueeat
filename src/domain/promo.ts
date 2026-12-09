import type { Promotion } from "./types";

/** Promo codes match case-insensitively: trim and uppercase before comparing. */
export function normalizePromoCode(code: string): string {
  return code.trim().toUpperCase();
}

/** A promo is usable when it exists, is active, and `now` is within [validFrom, validTo]. */
export function isPromoUsable(promo: Promotion | null, now: Date): boolean {
  if (!promo || !promo.active) return false;
  const t = now.getTime();
  return t >= Date.parse(promo.validFrom) && t <= Date.parse(promo.validTo);
}
