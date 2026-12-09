// Server-only: signed staff session tokens. No session table: the token carries only who and which
// epoch, and every request reloads the employee (see staff-session.ts).
// Format: base64url(JSON claims) + "." + base64url(HMAC-SHA256(secret, first segment)).
import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "ae_staff";
/** 12 hours. */
export const SESSION_TTL_SEC = 12 * 3600;
/** How far in the future `iat` may be (clock skew between instances). */
const MAX_SKEW_SEC = 60;

export interface SessionClaims {
  /** Employee id. */
  sub: string;
  /** The employee's sessionEpoch when the token was issued. */
  epoch: number;
  /** Issued at, seconds since the Unix epoch. */
  iat: number;
  /** Expires at, seconds since the Unix epoch. */
  exp: number;
}

const B64URL_RE = /^[A-Za-z0-9_-]+$/;

function mac(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signSession(claims: SessionClaims, secret: string): string {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `${payload}.${mac(payload, secret)}`;
}

/**
 * The claims of a token this secret signed, or null unless: exactly two base64url segments; the
 * HMAC matches (compared as text with timingSafeEqual after a length check, so a non-canonical
 * encoding of the same bytes is refused too); the JSON has a non-empty string sub and integer
 * epoch, iat and exp; iat <= now + 60; exp > now.
 */
export function verifySession(token: string, secret: string, nowSec: number): SessionClaims | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!B64URL_RE.test(payload) || !B64URL_RE.test(sig)) return null;

  const given = Buffer.from(sig, "utf8");
  const expected = Buffer.from(mac(payload, secret), "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const { sub, epoch, iat, exp } = raw as Record<string, unknown>;
  if (typeof sub !== "string" || sub === "") return null;
  if (!Number.isInteger(epoch) || !Number.isInteger(iat) || !Number.isInteger(exp)) return null;
  const claims: SessionClaims = { sub, epoch: epoch as number, iat: iat as number, exp: exp as number };
  if (claims.iat > nowSec + MAX_SKEW_SEC || claims.exp <= nowSec) return null;
  return claims;
}
