import type { NextConfig } from "next";
import { demoModeFromEnv, paymentProviderFromEnv } from "./src/lib/env";

// Decided once, at build time, and inlined everywhere (layout, client provider and API routes)
// through isDemoMode(). Build with the same env you run with.
const demo = demoModeFromEnv(process.env);
// Which payment screen the diner app shows. Demo mode always uses the mock provider.
const payments = demo ? "mock" : paymentProviderFromEnv(process.env);

// Where table QR codes point (src/domain/qr.ts). Inlined at build time like the flags above, so the
// build must see the same PUBLIC_BASE_URL it runs with. Empty means "the page's own origin".
const baseUrl = process.env.PUBLIC_BASE_URL ?? "";

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_AMBATUEEAT_DEMO: String(demo),
    NEXT_PUBLIC_AMBATUEEAT_PAYMENTS: payments,
    NEXT_PUBLIC_AMBATUEEAT_BASE_URL: baseUrl,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
