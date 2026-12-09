"use client";
// The insights for a range, kept fresh: useAdminData loads them (and reloads on demo.reset), and
// order.changed reloads them through a 5-second throttle, so a burst of kitchen taps costs one
// leading and one trailing aggregate call. A null range (Reports before its dates are known) loads
// nothing.
import { useEffect, useEffectEvent } from "react";
import { useBus } from "@/data/store-provider";
import { rangeKey, type Insights, type InsightsRange } from "@/domain/insights";
import { createThrottle } from "@/lib/throttle";
import { useAdminData, type AdminLoadError } from "../use-admin-data";

export const INSIGHTS_RELOAD_MS = 5000;

export function useInsights(range: InsightsRange | null): {
  data: Insights | null;
  error: AdminLoadError | null;
  reload(): Promise<void>;
} {
  const bus = useBus();
  const key = range ? rangeKey(range) : null;
  const { data, error, reload } = useAdminData<Insights | null>(
    async (store) => (range ? store.getInsights(range) : null),
    { deps: [key] },
  );

  const onChanged = useEffectEvent(() => {
    if (key !== null) void reload();
  });
  useEffect(() => {
    const throttle = createThrottle(() => onChanged(), INSIGHTS_RELOAD_MS);
    const off = bus.subscribe((e) => {
      if (e.type === "order.changed") throttle.call();
    });
    return () => {
      off();
      throttle.cancel();
    };
  }, [bus]);

  // A stale answer for another range is never shown under the new one.
  const current = data && key !== null && rangeKey(data.range) === key ? data : null;
  return { data: current, error, reload };
}
