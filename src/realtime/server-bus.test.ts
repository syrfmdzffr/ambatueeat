// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/server", () => ({ connection: async () => {} }));

import { GET } from "@/app/api/events/route";
import { serverBus } from "./server-bus";

beforeEach(() => {
  // /api/events exists only in real mode.
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
  vi.stubEnv("DATABASE_URL", "file:./unused-by-tests.db");
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("serverBus", () => {
  it("is cached on globalThis so module reloads share one bus", async () => {
    vi.resetModules();
    const again = (await import("./server-bus")).serverBus;
    expect(again).toBe(serverBus);
  });

  it("delivers to subscribers once and stops after unsubscribe", () => {
    const fn = vi.fn();
    const off = serverBus.subscribe(fn);
    serverBus.publish({ type: "demo.reset" });
    off();
    off();
    serverBus.publish({ type: "demo.reset" });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("a throwing subscriber does not break publish or other subscribers", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const good = vi.fn();
    const offBad = serverBus.subscribe(() => {
      throw new Error("boom");
    });
    const offGood = serverBus.subscribe(good);
    expect(() => serverBus.publish({ type: "demo.reset" })).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
    offBad();
    offGood();
    spy.mockRestore();
  });
});

describe("GET /api/events", () => {
  it("answers 404 NOT_FOUND in demo mode without subscribing", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    const before = serverBus.subscriberCount();
    const res = await GET(new Request("http://localhost/api/events"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "NOT_FOUND" });
    expect(serverBus.subscriberCount()).toBe(before);
  });

  it("streams bus events as SSE and unsubscribes on abort", async () => {
    const before = serverBus.subscriberCount();
    const ac = new AbortController();
    const res = await GET(new Request("http://localhost/api/events", { signal: ac.signal }));
    expect(res.headers.get("Content-Type")).toMatch(/^text\/event-stream/);
    expect(res.headers.get("Cache-Control")).toMatch(/no-cache/);
    expect(serverBus.subscriberCount()).toBe(before + 1);

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let text = "";
    serverBus.publish({ type: "cart.changed", sessionId: "s1" });
    while (!text.includes("cart.changed")) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value);
    }
    expect(text).toContain(`data: ${JSON.stringify({ type: "cart.changed", sessionId: "s1" })}\n\n`);

    ac.abort();
    expect(serverBus.subscriberCount()).toBe(before);
    const end = await reader.read();
    expect(end.done).toBe(true);
  });

  it("sends a ping comment every 25 seconds", async () => {
    vi.useFakeTimers();
    const ac = new AbortController();
    const res = await GET(new Request("http://localhost/api/events", { signal: ac.signal }));
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    await reader.read(); // initial preamble
    vi.advanceTimersByTime(25_000);
    const { value } = await reader.read();
    expect(decoder.decode(value)).toBe(": ping\n\n");
    ac.abort();
  });

  it("unsubscribes when the client cancels the stream", async () => {
    const before = serverBus.subscriberCount();
    const res = await GET(new Request("http://localhost/api/events"));
    expect(serverBus.subscriberCount()).toBe(before + 1);
    await res.body!.cancel();
    expect(serverBus.subscriberCount()).toBe(before);
  });
});
