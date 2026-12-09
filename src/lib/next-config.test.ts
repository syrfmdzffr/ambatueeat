// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** next.config.ts reads the env when it is imported, so each case imports a fresh copy. */
async function freshConfig() {
  vi.resetModules();
  return (await import("../../next.config")).default;
}

describe("next.config", () => {
  it("every route forbids framing by other sites", async () => {
    expect(await nextConfig.headers!()).toContainEqual({
      source: "/:path*",
      headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
    });
  });

  it("redirects / to /demo only in demo mode", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    expect(await (await freshConfig()).redirects!()).toEqual([{ source: "/", destination: "/demo", permanent: false }]);

    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
    vi.stubEnv("DATABASE_URL", "file:./x.db");
    expect(await (await freshConfig()).redirects!()).toEqual([]);
  });
});
