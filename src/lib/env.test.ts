import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AI_PER_IP_DAILY,
  MIN_SESSION_SECRET,
  aiDailyCapFromEnv,
  aiEnabledFromEnv,
  clientAiEnabled,
  clientBaseUrl,
  clientPaymentKind,
  DEFAULT_DEMO_FRAME_ANCESTORS,
  frameAncestorsFromEnv,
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

describe("AI fallback env", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("aiEnabledFromEnv needs a key outside demo mode", () => {
    expect(aiEnabledFromEnv({})).toBe(false);
    expect(aiEnabledFromEnv({ DATABASE_URL: "file:./dev.db" })).toBe(false);
    expect(aiEnabledFromEnv({ DATABASE_URL: "file:./dev.db", ANTHROPIC_API_KEY: "   " })).toBe(false);
    expect(aiEnabledFromEnv({ ANTHROPIC_API_KEY: "k" })).toBe(false);
    expect(
      aiEnabledFromEnv({ ANTHROPIC_API_KEY: "k", DATABASE_URL: "file:./dev.db", NEXT_PUBLIC_DEMO_MODE: "true" }),
    ).toBe(false);
    expect(aiEnabledFromEnv({ ANTHROPIC_API_KEY: "k", DATABASE_URL: "file:./dev.db" })).toBe(true);
  });

  it("aiDailyCapFromEnv defaults to 300 and clamps to 1-2000", () => {
    expect(aiDailyCapFromEnv({})).toBe(300);
    expect(aiDailyCapFromEnv({ AI_DAILY_CAP: "" })).toBe(300);
    expect(aiDailyCapFromEnv({ AI_DAILY_CAP: "0" })).toBe(1);
    expect(aiDailyCapFromEnv({ AI_DAILY_CAP: "99999" })).toBe(2000);
    expect(aiDailyCapFromEnv({ AI_DAILY_CAP: "abc" })).toBe(300);
    expect(aiDailyCapFromEnv({ AI_DAILY_CAP: "12.5" })).toBe(300);
    expect(aiDailyCapFromEnv({ AI_DAILY_CAP: " 50 " })).toBe(50);
    expect(AI_PER_IP_DAILY).toBe(20);
  });

  it("clientAiEnabled reads only the build flag", () => {
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_AI", undefined);
    vi.stubEnv("ANTHROPIC_API_KEY", "k");
    expect(clientAiEnabled()).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_AI", "true");
    expect(clientAiEnabled()).toBe(true);
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_AI", "false");
    expect(clientAiEnabled()).toBe(false);
  });
});

describe("frameAncestorsFromEnv", () => {
  const real = { DATABASE_URL: "file:./x.db" };
  const demo = { NEXT_PUBLIC_DEMO_MODE: "true" };

  it("allows only 'self' in real mode, whatever DEMO_FRAME_ANCESTORS says", () => {
    expect(frameAncestorsFromEnv(real)).toBe("'self'");
    expect(frameAncestorsFromEnv({ ...real, DEMO_FRAME_ANCESTORS: "https://evil.example" })).toBe("'self'");
  });

  it("allows the portfolio origins in demo mode by default", () => {
    expect(frameAncestorsFromEnv(demo)).toBe(`'self' ${DEFAULT_DEMO_FRAME_ANCESTORS.join(" ")}`);
    expect(frameAncestorsFromEnv({ ...demo, DEMO_FRAME_ANCESTORS: "  " })).toBe(
      `'self' ${DEFAULT_DEMO_FRAME_ANCESTORS.join(" ")}`,
    );
  });

  it("uses DEMO_FRAME_ANCESTORS when set, keeping only https origins", () => {
    expect(
      frameAncestorsFromEnv({
        ...demo,
        DEMO_FRAME_ANCESTORS: "https://A.example.com/, http://b.example.com https://c.example:8443 * 'unsafe-inline' https://a.example.com; script-src *",
      }),
    ).toBe("'self' https://a.example.com https://c.example:8443");
  });

  it("allows only 'self' when DEMO_FRAME_ANCESTORS is none", () => {
    expect(frameAncestorsFromEnv({ ...demo, DEMO_FRAME_ANCESTORS: "none" })).toBe("'self'");
  });
});
