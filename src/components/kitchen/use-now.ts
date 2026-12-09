"use client";
// The board's clock: null until mounted (so the server prerender reads no time), then the
// injected `now()` read straight after mount and again every `tickMs`.
import { useEffect, useEffectEvent, useState } from "react";

export function useNow(now: () => Date, tickMs: number = 1000): Date | null {
  const [value, setValue] = useState<Date | null>(null);
  const tick = useEffectEvent(() => setValue(now()));
  useEffect(() => {
    // The first read is deferred a task rather than set in the effect body (no cascading render).
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, tickMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [tickMs]);
  return value;
}
