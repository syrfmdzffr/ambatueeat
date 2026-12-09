// Table QR codes: the token alphabet, fresh tokens and the URL a QR code points at.

/** No 0/o, 1/l/i: easy to read aloud and to type from a printed sheet. */
export const QR_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const TOKEN_LENGTH = 10;
/** Bytes at or above this would favour the first letters (256 % 31 = 8), so they are dropped. */
const BYTE_CUTOFF = 256 - (256 % QR_ALPHABET.length);

function cryptoBytes(n: number): Uint8Array {
  return globalThis.crypto.getRandomValues(new Uint8Array(n));
}

/** A 10-character token from QR_ALPHABET, drawn with rejection sampling (no modulo bias). */
export function newQrToken(randomBytes: (n: number) => Uint8Array = cryptoBytes): string {
  let token = "";
  while (token.length < TOKEN_LENGTH) {
    for (const b of randomBytes(16)) {
      if (b >= BYTE_CUTOFF) continue;
      token += QR_ALPHABET[b % QR_ALPHABET.length];
      if (token.length === TOKEN_LENGTH) break;
    }
  }
  return token;
}

/**
 * The base the QR codes point at: `configured` (PUBLIC_BASE_URL) when it is an http(s) URL,
 * with its path kept, trailing slashes trimmed and query/hash dropped; otherwise `origin`.
 * The request's Host header is never used: behind a proxy it names the internal host.
 */
export function qrBaseUrl(configured: string | undefined, origin: string): string {
  if (!configured) return origin;
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    return origin;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return origin;
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export function tableQrUrl(base: string, token: string): string {
  return `${base}/t/${encodeURIComponent(token)}`;
}

/** True for localhost, 127.x and [::1]: a phone scanning the QR could not open these. */
export function isLocalOrigin(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return host === "localhost" || host.endsWith(".localhost") || /^127\./.test(host) || host === "[::1]";
}
