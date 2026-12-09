// Browser-safe: which table a diner page belongs to, read from its path (/t/<token>/…).
// Real mode sends this token with the calls that are scoped to one table (bill shares and the
// event stream), since the QR token is what proves a diner sits at that table.
// No server imports: this runs in the browser.

/** The query parameter that carries the table's QR token. */
export const TABLE_PARAM = "table";

/** "/t/abc/cart" → "abc"; "/t/" or "/kitchen" → null. Percent escapes are decoded. */
export function tableTokenFromPath(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  const m = /^\/t\/([^/]+)/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

/** The table token of the page this runs on, or null off a diner page (and on the server). */
export function currentTableToken(): string | null {
  return tableTokenFromPath(globalThis.location?.pathname);
}

/** The event stream URL: scoped to a table on diner pages, the staff stream elsewhere. */
export function eventsUrl(tableToken: string | null): string {
  if (tableToken === null) return "/api/events";
  return `/api/events?${new URLSearchParams({ [TABLE_PARAM]: tableToken })}`;
}
