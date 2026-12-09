// Server-only: an in-memory, per-process limit on failed staff logins.
// Limits (documented): the IP comes from clientIp (x-real-ip, else the last X-Forwarded-For hop). Behind
// a proxy that sets neither, a client could still dodge the IP rule, but not the per-ID one;
// several serverless instances each keep their own counts. Acceptable for a single restaurant.

import { clientIp } from "@/lib/client-ip";

export interface LoginLimiter {
  /** Seconds until every key is under its limit again; 0 when none is over. */
  retryAfterSec(keys: string[]): number;
  /** Counts one failed attempt against each key. */
  fail(keys: string[]): void;
  /**
   * Seconds to wait when any key is over its limit (nothing is counted then); otherwise counts one
   * attempt against each key and returns 0. Counting before the password is checked means parallel
   * guesses cannot all slip in while the first ones are still being hashed.
   */
  reserve(keys: string[]): number;
  /** Takes back one counted attempt per key (a sign-in that succeeded or could not be checked). */
  release(keys: string[]): void;
  /** Forgets one key's failures (a successful sign-in clears its ID). */
  clear(key: string): void;
  /** Forgets everything. For tests. */
  reset(): void;
}

/** A key `${prefix}:…` is limited to `max` failures per fixed window of `windowMs`, starting at its first failure. */
export interface LimitRule {
  prefix: string;
  max: number;
  windowMs: number;
}

/** Above this many tracked keys, expired ones are swept on the next failure. */
const SWEEP_AT = 10_000;

export function createLoginLimiter(rules: LimitRule[], now: () => number = () => Date.now()): LoginLimiter {
  const counts = new Map<string, { count: number; resetAt: number }>();
  const ruleOf = (key: string) => rules.find((r) => key.startsWith(`${r.prefix}:`));

  /** The key's live entry; an expired one is dropped. */
  function entryOf(key: string, at: number) {
    const entry = counts.get(key);
    if (entry && entry.resetAt <= at) {
      counts.delete(key);
      return undefined;
    }
    return entry;
  }

  function retryAfterSec(keys: string[]): number {
    const at = now();
    let wait = 0;
    for (const key of keys) {
      const rule = ruleOf(key);
      const entry = rule && entryOf(key, at);
      if (rule && entry && entry.count >= rule.max) wait = Math.max(wait, Math.ceil((entry.resetAt - at) / 1000));
    }
    return wait;
  }

  function fail(keys: string[]): void {
    const at = now();
    if (counts.size > SWEEP_AT) for (const key of [...counts.keys()]) entryOf(key, at);
    for (const key of keys) {
      const rule = ruleOf(key);
      if (!rule) continue;
      const entry = entryOf(key, at);
      if (entry) entry.count++;
      else counts.set(key, { count: 1, resetAt: at + rule.windowMs });
    }
  }

  return {
    retryAfterSec,
    fail,
    reserve(keys) {
      const wait = retryAfterSec(keys);
      if (wait === 0) fail(keys);
      return wait;
    },
    release(keys) {
      const at = now();
      for (const key of keys) {
        const entry = entryOf(key, at);
        if (!entry) continue;
        if (entry.count <= 1) counts.delete(key);
        else entry.count--;
      }
    },
    clear(key) {
      counts.delete(key);
    },
    reset() {
      counts.clear();
    },
  };
}

const WINDOW_MS = 15 * 60_000;

/** Per staff ID: 5 failures per 15 minutes. Per client IP: 20 failures per 15 minutes. */
export const LOGIN_LIMITS: LimitRule[] = [
  { prefix: "id", max: 5, windowMs: WINDOW_MS },
  { prefix: "ip", max: 20, windowMs: WINDOW_MS },
];

// Versioned: a dev-server reload must not reuse a limiter built by older code without reserve().
const cache = globalThis as unknown as { __ambatueeatLoginLimiterV2?: LoginLimiter };

/** The process-wide limiter, kept on globalThis so dev-server reloads keep the counts. */
export const loginLimiter: LoginLimiter = (cache.__ambatueeatLoginLimiterV2 ??= createLoginLimiter(LOGIN_LIMITS));

/** The submitted staff ID as compared everywhere: trimmed and lowercased. */
export function normalizeStaffId(employeeId: string): string {
  return employeeId.trim().toLowerCase();
}

/** [`id:<normalised id>`, `ip:<clientIp: x-real-ip, else the last X-Forwarded-For hop, or "unknown">`]. */
export function loginKeys(employeeId: string, request: Request): string[] {
  return [`id:${normalizeStaffId(employeeId)}`, `ip:${clientIp(request)}`];
}
