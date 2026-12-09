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
 * Server-only. PAYMENT_PROVIDER: "mock" (the default when unset) or "toyyibpay".
 * Fails closed: any other value counts as "toyyibpay", so a typo never re-enables mock payments.
 */
export function paymentProvider(): PaymentProvider {
  const v = (process.env.PAYMENT_PROVIDER ?? "").trim().toLowerCase();
  return v === "" || v === "mock" ? "mock" : "toyyibpay";
}
