/** Formats integer sen for display: 1290 -> "RM 12.90". */
export function formatRM(sen: number): string {
  const sign = sen < 0 ? "-" : "";
  const abs = Math.abs(Math.round(sen));
  const ringgit = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  return `${sign}RM ${ringgit}.${cents}`;
}
