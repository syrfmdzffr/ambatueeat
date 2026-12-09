// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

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
  it("in real mode, every route forbids framing by other sites", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
    vi.stubEnv("DATABASE_URL", "file:./x.db");
    expect(await (await freshConfig()).headers!()).toContainEqual({
      source: "/:path*",
      headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
    });
  });

  it("in demo mode, the portfolio may frame the demo", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("DEMO_FRAME_ANCESTORS", undefined);
    const [rule] = await (await freshConfig()).headers!();
    expect(rule.headers[0].value).toBe(
      "frame-ancestors 'self' https://mmuizasyraf.vercel.app https://mmuizasyraf.dev https://www.mmuizasyraf.dev",
    );
  });

  it("redirects / to /demo only in demo mode", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    expect(await (await freshConfig()).redirects!()).toEqual([{ source: "/", destination: "/demo", permanent: false }]);

    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
    vi.stubEnv("DATABASE_URL", "file:./x.db");
    expect(await (await freshConfig()).redirects!()).toEqual([]);
  });
});
