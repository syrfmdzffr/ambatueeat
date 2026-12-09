// Test helper: staff session cookies signed with a made-up secret (node environment only).
import { SESSION_COOKIE, SESSION_TTL_SEC, signSession } from "@/auth/session-token";

/** 48 characters, made up for tests. Stub SESSION_SECRET with it. */
export const TEST_SESSION_SECRET = "ae-test-only-session-secret-48-chars-0123456789x";

/** A `cookie` header value ("ae_staff=…") for `employeeId`, as a successful login would set it. */
export function staffCookie(
  employeeId: string,
  opts: { epoch?: number; secret?: string; nowSec?: number; ttlSec?: number } = {},
): string {
  const iat = opts.nowSec ?? Math.floor(Date.now() / 1000);
  const token = signSession(
    { sub: employeeId, epoch: opts.epoch ?? 0, iat, exp: iat + (opts.ttlSec ?? SESSION_TTL_SEC) },
    opts.secret ?? TEST_SESSION_SECRET,
  );
  return `${SESSION_COOKIE}=${token}`;
}
