/**
 * Demo mode is the default: it is on when NEXT_PUBLIC_DEMO_MODE is "true",
 * or when no DATABASE_URL is configured.
 */
export function isDemoMode(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === "true") return true;
  return !process.env.DATABASE_URL;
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
