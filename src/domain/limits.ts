// Input bounds shared by every DataStore and the /api layer. Out of bounds is BAD_REQUEST.
export const MAX_QTY = 99;
export const MAX_REMARKS = 200;
export const MAX_DISPLAY_NAME = 40;

/** A whole number from 0 (remove) to MAX_QTY. */
export function isValidQty(qty: unknown): qty is number {
  return typeof qty === "number" && Number.isInteger(qty) && qty >= 0 && qty <= MAX_QTY;
}

export function isValidRemarks(remarks: string | undefined): boolean {
  return remarks === undefined || remarks.length <= MAX_REMARKS;
}

/** The trimmed display name, or null when it is blank or longer than MAX_DISPLAY_NAME. */
export function normalizeDisplayName(name: string): string | null {
  const trimmed = name.trim();
  return trimmed.length >= 1 && trimmed.length <= MAX_DISPLAY_NAME ? trimmed : null;
}
