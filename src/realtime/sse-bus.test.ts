import { afterEach, describe, expect, it, vi } from "vitest";
import { createSseBus } from "./sse-bus";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  close() {
    this.closed = true;
  }
  emit(data: string) {
    this.onmessage?.(new MessageEvent("message", { data }));
  }
}

afterEach(() => {
  FakeEventSource.instances = [];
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
});
