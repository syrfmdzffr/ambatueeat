import type { NextConfig } from "next";
import { demoModeFromEnv } from "./src/lib/env";

// Decided once, at build time, and inlined everywhere (layout, client provider and API routes)
// through isDemoMode(). Build with the same env you run with.
const demo = demoModeFromEnv(process.env);

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_AMBATUEEAT_DEMO: String(demo) },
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
