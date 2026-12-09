// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

describe("next.config", () => {
  it("every route forbids framing by other sites", async () => {
    expect(await nextConfig.headers!()).toContainEqual({
      source: "/:path*",
      headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }],
    });
  });
});
