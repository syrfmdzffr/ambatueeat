import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MIN_SESSION_SECRET,
  clientBaseUrl,
  clientPaymentKind,
  isDemoMode,
  paymentProvider,
  paymentProviderFromEnv,
  sessionSecretFromEnv,
} from "./env";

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

describe("paymentProviderFromEnv", () => {
  it("defaults to mock and normalises case and spaces", () => {
    expect(paymentProviderFromEnv({})).toBe("mock");
    expect(paymentProviderFromEnv({ PAYMENT_PROVIDER: "ToyyibPay " })).toBe("toyyibpay");
    expect(paymentProviderFromEnv({ PAYMENT_PROVIDER: "stripe" })).toBe("toyyibpay");
  });
});

describe("clientPaymentKind", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("follows the build-time NEXT_PUBLIC_AMBATUEEAT_PAYMENTS flag when it is set", () => {
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_PAYMENTS", "toyyibpay");
    expect(clientPaymentKind()).toBe("toyyibpay");
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_PAYMENTS", "mock");
    expect(clientPaymentKind()).toBe("mock");
  });

  it("is mock in demo mode even with PAYMENT_PROVIDER=toyyibpay", () => {
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_PAYMENTS", undefined);
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", "true");
    vi.stubEnv("PAYMENT_PROVIDER", "toyyibpay");
    expect(clientPaymentKind()).toBe("mock");
  });

  it("uses the env rule in real mode when the flag is absent", () => {
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_PAYMENTS", undefined);
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", "false");
    vi.stubEnv("PAYMENT_PROVIDER", "toyyibpay");
    expect(clientPaymentKind()).toBe("toyyibpay");
  });
});

describe("sessionSecretFromEnv", () => {
  it("needs at least 32 characters after trimming", () => {
    expect(sessionSecretFromEnv({})).toBeNull();
    expect(sessionSecretFromEnv({ SESSION_SECRET: "" })).toBeNull();
    expect(sessionSecretFromEnv({ SESSION_SECRET: "x".repeat(31) })).toBeNull();
    expect(sessionSecretFromEnv({ SESSION_SECRET: ` ${"x".repeat(31)} ` })).toBeNull();
    expect(sessionSecretFromEnv({ SESSION_SECRET: "x".repeat(MIN_SESSION_SECRET) })).toBe("x".repeat(32));
    expect(sessionSecretFromEnv({ SESSION_SECRET: ` ${"y".repeat(40)}\n` })).toBe("y".repeat(40));
  });
});

describe("clientBaseUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("clientBaseUrl reads the build-time flag", () => {
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_BASE_URL", "https://eat.example.my");
    expect(clientBaseUrl()).toBe("https://eat.example.my");
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_BASE_URL", "");
    expect(clientBaseUrl()).toBeUndefined();
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_BASE_URL", undefined);
    expect(clientBaseUrl()).toBeUndefined();
  });
});
