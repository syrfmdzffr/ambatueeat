import type { NextConfig } from "next";
import { aiEnabledFromEnv, demoModeFromEnv, frameAncestorsFromEnv, paymentProviderFromEnv } from "./src/lib/env";

// Decided once, at build time, and inlined everywhere (layout, client provider and API routes)
// through isDemoMode(). Build with the same env you run with.
const demo = demoModeFromEnv(process.env);
// Which payment screen the diner app shows. Demo mode always uses the mock provider.
const payments = demo ? "mock" : paymentProviderFromEnv(process.env);

// Where table QR codes point (src/domain/qr.ts). Inlined at build time like the flags above, so the
// build must see the same PUBLIC_BASE_URL it runs with. Empty means "the page's own origin".
const baseUrl = process.env.PUBLIC_BASE_URL ?? "";

// Whether the diner app offers "Ask AI": real mode with ANTHROPIC_API_KEY set. A boolean only; the
// key itself is never inlined and stays on the server (src/assistant/claude-server.ts).
const ai = !demo && aiEnabledFromEnv(process.env);

const frameAncestors = frameAncestorsFromEnv(process.env);

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_AMBATUEEAT_DEMO: String(demo),
    NEXT_PUBLIC_AMBATUEEAT_PAYMENTS: payments,
    NEXT_PUBLIC_AMBATUEEAT_BASE_URL: baseUrl,
    NEXT_PUBLIC_AMBATUEEAT_AI: String(ai),
  },
  cacheComponents: true,
  // /demo frames the diner, kitchen and admin pages from the same origin. In real mode no other
  // site may frame any page (clickjacking the staff screens); a demo build may also be framed by
  // the portfolio origins in frameAncestorsFromEnv.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "Content-Security-Policy", value: `frame-ancestors ${frameAncestors}` }],
      },
    ];
  },
  // The demo is the landing page of a demo build (307, so a later real-mode build at the same
  // address is not shadowed by a cached redirect). Real mode keeps / as the staff index.
  async redirects() {
    return demo ? [{ source: "/", destination: "/demo", permanent: false }] : [];
  },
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
