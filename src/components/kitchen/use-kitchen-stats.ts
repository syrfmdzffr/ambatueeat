"use client";
// The kitchen header's "Avg prep today": loads on mount, and again when an order becomes Ready
// (the only change that moves the average) or the demo is reset.
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useBus, useStore } from "@/data/store-provider";
import type { KitchenStats } from "@/domain/insights";
import { createLatestOnly } from "@/lib/latest-only";
import type { AppEvent } from "@/realtime/events";

/** null until the first load answers. A failed load logs and keeps the last value. */
export function useKitchenStats(): KitchenStats | null {
  const store = useStore();
  const bus = useBus();
  const [stats, setStats] = useState<KitchenStats | null>(null);
  const [latest] = useState(createLatestOnly);

  const load = useCallback(
    () =>
      latest(() => store.getKitchenStats()).then(
        (r) => {
          if (r.current) setStats(r.value);
        },
        (r: { current: boolean; error: unknown }) => {
          if (r.current) console.error("[kitchen] getKitchenStats failed", r.error);
        },
      ),
    [latest, store],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const onEvent = useEffectEvent((e: AppEvent) => {
    if ((e.type === "order.changed" && e.order.status === "Ready") || e.type === "demo.reset") void load();
  });
  useEffect(() => bus.subscribe((e) => onEvent(e)), [bus]);

  return stats;
}
