/**
 * Demo mode is the default: it is on when NEXT_PUBLIC_DEMO_MODE is "true",
 * or when no DATABASE_URL is configured.
 */
export function isDemoMode(): boolean {
  if (process.env.NEXT_PUBLIC_DEMO_MODE === "true") return true;
  return !process.env.DATABASE_URL;
}
