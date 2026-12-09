import { afterEach, describe, expect, it, vi } from "vitest";
import { isDemoMode } from "./env";

describe("isDemoMode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is true with no env set", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
    vi.stubEnv("DATABASE_URL", undefined);
    expect(isDemoMode()).toBe(true);
  });

  it("is true when NEXT_PUBLIC_DEMO_MODE is 'true', even if DATABASE_URL is set", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    vi.stubEnv("DATABASE_URL", "file:./dev.db");
    expect(isDemoMode()).toBe(true);
  });

  it("is false when DATABASE_URL is set and the demo flag is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
    vi.stubEnv("DATABASE_URL", "file:./dev.db");
    expect(isDemoMode()).toBe(false);
  });
});
