// Leading and trailing throttle: the first call runs at once; calls within the next `ms` collapse
// into one trailing run at the end of the window, which starts a new window. So a burst of events
// costs at most two runs, and runs are never closer than `ms` apart.

export interface ThrottleTimers {
  set: typeof setTimeout;
  clear: typeof clearTimeout;
  now(): number;
}

// Read the globals at call time, so fake timers installed after import still apply.
const defaultTimers: ThrottleTimers = {
  set: ((cb: () => void, ms?: number) => setTimeout(cb, ms)) as typeof setTimeout,
  clear: ((id?: ReturnType<typeof setTimeout>) => clearTimeout(id)) as typeof clearTimeout,
  now: () => Date.now(),
};

export function createThrottle(
  fn: () => void,
  ms: number,
  timers: ThrottleTimers = defaultTimers,
): { call(): void; cancel(): void } {
  let last = Number.NEGATIVE_INFINITY;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending = false;

  function run() {
    last = timers.now();
    fn();
  }

  function fire() {
    timer = null;
    if (!pending) return;
    pending = false;
    run();
  }

  return {
    call() {
      const since = timers.now() - last;
      if (timer === null && since >= ms) {
        run();
        return;
      }
      pending = true;
      if (timer === null) timer = timers.set(fire, ms - since);
    },
    cancel() {
      if (timer !== null) timers.clear(timer);
      timer = null;
      pending = false;
    },
  };
}
