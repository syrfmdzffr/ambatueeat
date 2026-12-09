// Malaysia time (Asia/Kuala_Lumpur): UTC+8, no DST, whatever the device's zone.

const DAY_MS = 86_400_000;
export const MYT_OFFSET_MS = 8 * 3_600_000;

/** UTC ms of midnight, Malaysia time, on the day containing t. */
export function mytDayStart(t: number): number {
  return Math.floor((t + MYT_OFFSET_MS) / DAY_MS) * DAY_MS - MYT_OFFSET_MS;
}

const MAX_RANGE_DAYS = 366;

/** The Malaysia calendar day containing t, as "YYYY-MM-DD". */
export function mytYmd(t: number): string {
  return new Date(t + MYT_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC ms of Malaysia midnight on `ymd`; null unless it is a real "YYYY-MM-DD" date. */
export function mytYmdStart(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const utc = Date.UTC(y, mo - 1, d);
  const back = new Date(utc);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
  return utc - MYT_OFFSET_MS;
}

/**
 * The createdAt range for Malaysia days `fromYmd` to `toYmd`, both included: `until` is exclusive.
 * Null when a date is invalid, from is after to, or the range is longer than 366 days.
 */
export function mytRange(fromYmd: string, toYmd: string): { since: string; until: string } | null {
  const from = mytYmdStart(fromYmd);
  const to = mytYmdStart(toYmd);
  if (from === null || to === null || from > to) return null;
  const until = to + DAY_MS;
  if ((until - from) / DAY_MS > MAX_RANGE_DAYS) return null;
  return { since: new Date(from).toISOString(), until: new Date(until).toISOString() };
}

/** The Malaysia calendar date of `iso` for display: "9 Dec 2026" (BM: "9 Dis 2026"). */
export function formatMytDate(iso: string, lang: "en" | "bm"): string {
  return new Intl.DateTimeFormat(lang === "bm" ? "ms-MY" : "en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}
