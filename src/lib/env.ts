/**
 * The demo-mode rule: on when NEXT_PUBLIC_DEMO_MODE is "true", or when no DATABASE_URL is set.
 * next.config.ts applies it once at build time and bakes the answer into the bundle as
 * NEXT_PUBLIC_AMBATUEEAT_DEMO, so prerendered pages and API routes can never disagree.
 */
export function demoModeFromEnv(env: Record<string, string | undefined>): boolean {
  if (env.NEXT_PUBLIC_DEMO_MODE === "true") return true;
  return !env.DATABASE_URL;
}

/**
 * Whether the app runs in demo mode. Reads the build-time flag (inlined by Next.js; written as
 * a plain `process.env.X` access so the inlining works) and falls back to the env rule when it
 * is absent, as in tests. Build with the same env you run with.
 */
export function isDemoMode(): boolean {
  const built = process.env.NEXT_PUBLIC_AMBATUEEAT_DEMO;
  if (built === "true" || built === "false") return built === "true";
  return demoModeFromEnv(process.env);
}

export type PaymentProvider = "mock" | "toyyibpay";

/**
 * The PAYMENT_PROVIDER rule: "mock" (the default when unset) or "toyyibpay", ignoring case and spaces.
 * Fails closed: any other value counts as "toyyibpay", so a typo never re-enables mock payments.
 */
export function paymentProviderFromEnv(env: Record<string, string | undefined>): PaymentProvider {
  const v = (env.PAYMENT_PROVIDER ?? "").trim().toLowerCase();
  return v === "" || v === "mock" ? "mock" : "toyyibpay";
}

/** Server-only. The payment provider from PAYMENT_PROVIDER (see paymentProviderFromEnv). */
export function paymentProvider(): PaymentProvider {
  return paymentProviderFromEnv(process.env);
}

/**
 * Which payment flow the browser shows. Reads the build-time flag NEXT_PUBLIC_AMBATUEEAT_PAYMENTS
 * (set by next.config.ts; a plain `process.env.X` access so the inlining works) and falls back,
 * as in tests, to: demo mode is always "mock", otherwise the PAYMENT_PROVIDER rule.
 * Only says which screen to show; the server alone decides whether a share is paid.
 */
export function clientPaymentKind(): PaymentProvider {
  const built = process.env.NEXT_PUBLIC_AMBATUEEAT_PAYMENTS;
  if (built === "mock" || built === "toyyibpay") return built;
  return isDemoMode() ? "mock" : paymentProviderFromEnv(process.env);
}

/** Shortest SESSION_SECRET accepted. Anything shorter turns staff sign-in off (fail closed). */
export const MIN_SESSION_SECRET = 32;

/**
 * The staff session signing secret: SESSION_SECRET trimmed, or null when it is missing or shorter
 * than MIN_SESSION_SECRET. There is no fallback secret: null means real mode refuses every staff request.
 */
export function sessionSecretFromEnv(env: Record<string, string | undefined>): string | null {
  const secret = (env.SESSION_SECRET ?? "").trim();
  return secret.length >= MIN_SESSION_SECRET ? secret : null;
}

/** Server-only. The staff session secret from SESSION_SECRET (see sessionSecretFromEnv). */
export function sessionSecret(): string | null {
  return sessionSecretFromEnv(process.env);
}

/**
 * PUBLIC_BASE_URL as the browser sees it: the build-time flag NEXT_PUBLIC_AMBATUEEAT_BASE_URL (set by
 * next.config.ts; a plain `process.env.X` access so the inlining works). Empty means unset. The QR
 * codes point here when it is a valid http(s) URL (see qrBaseUrl), else at the page's own origin.
 */
export function clientBaseUrl(): string | undefined {
  const built = process.env.NEXT_PUBLIC_AMBATUEEAT_BASE_URL;
  return built ? built : undefined;
}

/** AI fallback calls one IP may make per Malaysia day. */
export const AI_PER_IP_DAILY = 20;
const AI_DAILY_CAP_DEFAULT = 300;
const AI_DAILY_CAP_MAX = 2000;

/**
 * Whether the "Ask AI" fallback may run: real mode (not demo) and a non-empty ANTHROPIC_API_KEY.
 * Only says whether a key is present; the key itself is read in src/assistant/claude-server.ts alone.
 */
export function aiEnabledFromEnv(env: Record<string, string | undefined>): boolean {
  if (demoModeFromEnv(env)) return false;
  return (env.ANTHROPIC_API_KEY ?? "").trim() !== "";
}

/** AI_DAILY_CAP: AI fallback calls per Malaysia day across every instance. Whole number, clamped 1-2000; default 300. */
export function aiDailyCapFromEnv(env: Record<string, string | undefined>): number {
  const raw = (env.AI_DAILY_CAP ?? "").trim();
  if (!/^\d+$/.test(raw)) return AI_DAILY_CAP_DEFAULT;
  return Math.min(AI_DAILY_CAP_MAX, Math.max(1, Number(raw)));
}

/**
 * Whether the browser offers "Ask AI": the build-time flag NEXT_PUBLIC_AMBATUEEAT_AI (set by
 * next.config.ts; a plain `process.env.X` access so the inlining works). False when absent, as in
 * tests. A boolean only: the key never reaches the browser, and the server re-checks every call.
 */
export function clientAiEnabled(): boolean {
  return process.env.NEXT_PUBLIC_AMBATUEEAT_AI === "true";
}

/** Sites allowed to frame a demo build when DEMO_FRAME_ANCESTORS is unset: the author's portfolio. */
export const DEFAULT_DEMO_FRAME_ANCESTORS = [
  "https://mmuizasyraf.vercel.app",
  "https://mmuizasyraf.dev",
  "https://www.mmuizasyraf.dev",
];

const HTTPS_ORIGIN = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{1,5})?$/;

/**
 * The CSP frame-ancestors value. Real mode allows only 'self', so no other site can frame the
 * staff screens. A demo build holds no real data, so it may also be framed by the origins in
 * DEMO_FRAME_ANCESTORS (space- or comma-separated https origins; anything else is dropped), or by
 * DEFAULT_DEMO_FRAME_ANCESTORS when that is unset. Set it to "none" to allow only 'self'.
 */
export function frameAncestorsFromEnv(env: Record<string, string | undefined>): string {
  if (!demoModeFromEnv(env)) return "'self'";
  const raw = env.DEMO_FRAME_ANCESTORS?.trim();
  const origins =
    raw === undefined || raw === ""
      ? DEFAULT_DEMO_FRAME_ANCESTORS
      : raw === "none"
        ? []
        : raw.split(/[\s,]+/).map((o) => o.toLowerCase().replace(/\/$/, "")).filter((o) => HTTPS_ORIGIN.test(o));
  return ["'self'", ...new Set(origins)].join(" ");
}
