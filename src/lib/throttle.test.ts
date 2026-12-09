import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createThrottle } from "./throttle";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createThrottle", () => {
  it("calls at once, then once more at the end of the window, never more", () => {
    const fn = vi.fn();
    const th = createThrottle(fn, 5000);
    for (let i = 0; i < 10; i++) {
      th.call();
      vi.advanceTimersByTime(400);
    }
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(20_000);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("a call after the window is a new leading run", () => {
    const fn = vi.fn();
    const th = createThrottle(fn, 5000);
    th.call();
    vi.advanceTimersByTime(6000);
    th.call();
    expect(fn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(10_000);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("a call just after the trailing run waits for the next window", () => {
    const fn = vi.fn();
    const th = createThrottle(fn, 5000);
    th.call();
    th.call();
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(2);
    th.call();
    expect(fn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("cancel drops the trailing run", () => {
    const fn = vi.fn();
    const th = createThrottle(fn, 5000);
    th.call();
    th.call();
    th.cancel();
    vi.advanceTimersByTime(10_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("takes injected timers", () => {
    let t = 0;
    const pending: Array<() => void> = [];
    const timers = {
      set: ((cb: () => void) => {
        pending.push(cb);
        return pending.length as unknown as ReturnType<typeof setTimeout>;
      }) as unknown as typeof setTimeout,
      clear: (() => {}) as typeof clearTimeout,
      now: () => t,
    };
    const fn = vi.fn();
    const th = createThrottle(fn, 1000, timers);
    th.call();
    th.call();
    expect(fn).toHaveBeenCalledTimes(1);
    t = 1000;
    pending.shift()!();
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
