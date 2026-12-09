// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import DemoPage from "./page";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/demo", () => {
  it("the demo route is notFound in real mode", () => {
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", "false");
    let thrown: unknown;
    try {
      DemoPage();
    } catch (e) {
      thrown = e;
    }
    expect(String((thrown as { digest?: unknown })?.digest)).toMatch(/^NEXT_HTTP_ERROR_FALLBACK;404/);

    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", "true");
    expect(DemoPage()).toBeTruthy();
  });
});
