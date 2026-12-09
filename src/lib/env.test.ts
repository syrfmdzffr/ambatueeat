import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isDemoMode, paymentProvider } from "./env";

describe("isDemoMode", () => {
  beforeEach(() => {
    // Set by next.config.ts at build time; unset here, so the fallback below is what runs.
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("follows the build-time NEXT_PUBLIC_AMBATUEEAT_DEMO flag when it is set", () => {
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", "false");
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
    vi.stubEnv("DATABASE_URL", undefined);
    expect(isDemoMode()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", "true");
    vi.stubEnv("DATABASE_URL", "file:./dev.db");
    expect(isDemoMode()).toBe(true);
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

describe("paymentProvider", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("defaults to mock", () => {
    vi.stubEnv("PAYMENT_PROVIDER", undefined);
    expect(paymentProvider()).toBe("mock");
    vi.stubEnv("PAYMENT_PROVIDER", "");
    expect(paymentProvider()).toBe("mock");
  });

  it("reads mock and toyyibpay, ignoring case and spaces", () => {
    vi.stubEnv("PAYMENT_PROVIDER", " Mock ");
    expect(paymentProvider()).toBe("mock");
    vi.stubEnv("PAYMENT_PROVIDER", "toyyibpay");
    expect(paymentProvider()).toBe("toyyibpay");
  });

  it("fails closed: an unknown value is not mock", () => {
    vi.stubEnv("PAYMENT_PROVIDER", "stripe");
    expect(paymentProvider()).toBe("toyyibpay");
  });
});
