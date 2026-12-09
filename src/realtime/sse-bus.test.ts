import { afterEach, describe, expect, it, vi } from "vitest";
import { SSE_RETRY_MAX_MS, SSE_RETRY_MIN_MS, createSseBus } from "./sse-bus";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  /** 0 connecting, 1 open, 2 closed (as EventSource). */
  readyState = 0;
  closed = false;
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  close() {
    this.closed = true;
    this.readyState = 2;
  }
  emit(data: string) {
    this.readyState = 1;
    this.onmessage?.(new MessageEvent("message", { data }));
  }
  /** The server refused the stream (a 401 or 404): the browser gives up on this source. */
  fail() {
    this.readyState = 2;
    this.onerror?.(new Event("error"));
  }
}

const latest = () => FakeEventSource.instances[FakeEventSource.instances.length - 1];

afterEach(() => {
  FakeEventSource.instances = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("createSseBus", () => {
  it("opens lazily on first subscribe and closes when the last subscriber leaves", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const bus = createSseBus("/api/events");
    expect(FakeEventSource.instances).toHaveLength(0);
    const offA = bus.subscribe(() => {});
    const offB = bus.subscribe(() => {});
    expect(FakeEventSource.instances).toHaveLength(1);
    const [es] = FakeEventSource.instances;
    expect(es.url).toBe("/api/events");
    offA();
    expect(es.closed).toBe(false);
    offB();
    expect(es.closed).toBe(true);
    bus.subscribe(() => {});
    expect(FakeEventSource.instances).toHaveLength(2);
  });

  it("delivers parsed events and ignores malformed ones", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const bus = createSseBus();
    const fn = vi.fn();
    bus.subscribe(fn);
    const [es] = FakeEventSource.instances;
    es.emit(JSON.stringify({ type: "cart.changed", sessionId: "s1" }));
    es.emit("{not json");
    es.emit(JSON.stringify({ type: "nope" }));
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith({ type: "cart.changed", sessionId: "s1" });
  });

  it("publish is a no-op", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    const bus = createSseBus();
    const fn = vi.fn();
    bus.subscribe(fn);
    bus.publish({ type: "demo.reset" });
    expect(fn).not.toHaveBeenCalled();
  });

  it("tolerates EventSource being undefined", () => {
    vi.stubGlobal("EventSource", undefined);
    const bus = createSseBus();
    let off = () => {};
    expect(() => (off = bus.subscribe(() => {}))).not.toThrow();
    expect(() => off()).not.toThrow();
  });

  it("builds the stream URL from a function when it opens", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    let url = "/api/events?table=x";
    const bus = createSseBus(() => url);
    url = "/api/events?table=y";
    bus.subscribe(() => {});
    expect(FakeEventSource.instances.map((es) => es.url)).toEqual(["/api/events?table=y"]);
  });

  it("reopens on the new URL when a subscriber arrives and the URL changed", () => {
    vi.stubGlobal("EventSource", FakeEventSource);
    let url = "/api/events?table=x";
    const bus = createSseBus(() => url);
    bus.subscribe(() => {});
    const [first] = FakeEventSource.instances;
    bus.subscribe(() => {});
    expect(FakeEventSource.instances).toHaveLength(1);
    url = "/api/events";
    bus.subscribe(() => {});
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(first.closed).toBe(true);
    expect(latest().url).toBe("/api/events");
  });

  it("ignores errors the browser recovers from by itself", () => {
    vi.useFakeTimers();
    vi.stubGlobal("EventSource", FakeEventSource);
    const bus = createSseBus("/api/events");
    bus.subscribe(() => {});
    const [es] = FakeEventSource.instances;
    es.readyState = 0;
    es.onerror?.(new Event("error"));
    vi.advanceTimersByTime(SSE_RETRY_MAX_MS * 2);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(es.closed).toBe(false);
  });

  it("retries after the server closes the stream, backing off from 5 s to 60 s", () => {
    vi.useFakeTimers();
    vi.stubGlobal("EventSource", FakeEventSource);
    expect(SSE_RETRY_MIN_MS).toBe(5_000);
    expect(SSE_RETRY_MAX_MS).toBe(60_000);
    const bus = createSseBus("/api/events");
    const fn = vi.fn();
    const off = bus.subscribe(fn);

    latest().fail();
    vi.advanceTimersByTime(4_999);
    expect(FakeEventSource.instances).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.instances).toHaveLength(2);

    latest().fail();
    vi.advanceTimersByTime(9_999);
    expect(FakeEventSource.instances).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect(FakeEventSource.instances).toHaveLength(3);

    // 20 s, 40 s, then capped at 60 s.
    for (const gap of [20_000, 40_000, 60_000, 60_000]) {
      const before = FakeEventSource.instances.length;
      latest().fail();
      vi.advanceTimersByTime(gap - 1);
      expect(FakeEventSource.instances).toHaveLength(before);
      vi.advanceTimersByTime(1);
      expect(FakeEventSource.instances).toHaveLength(before + 1);
    }

    // A delivered message resets the gap, and the retried source delivers to subscribers.
    latest().emit(JSON.stringify({ type: "demo.reset" }));
    expect(fn).toHaveBeenCalledWith({ type: "demo.reset" });
    const before = FakeEventSource.instances.length;
    latest().fail();
    vi.advanceTimersByTime(SSE_RETRY_MIN_MS);
    expect(FakeEventSource.instances).toHaveLength(before + 1);

    // The last subscriber leaving cancels a pending retry.
    latest().fail();
    off();
    vi.advanceTimersByTime(SSE_RETRY_MAX_MS * 2);
    expect(FakeEventSource.instances).toHaveLength(before + 1);
  });
});
