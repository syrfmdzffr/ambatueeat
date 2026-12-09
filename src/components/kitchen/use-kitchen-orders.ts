"use client";
// The kitchen board's data: active orders (New, Cooking, Ready) with the menu and tables,
// kept fresh from the bus, plus the orders that newly reached New since the last refresh.
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useBus, useStore } from "@/data/store-provider";
import { KITCHEN_COLUMNS, newArrivals } from "@/domain/kitchen";
import type { DiningTable, Item, Order } from "@/domain/types";
import { createLatestOnly } from "@/lib/latest-only";
import type { AppEvent } from "@/realtime/events";

export interface KitchenData {
  orders: Order[];
  items: Item[];
  tables: DiningTable[];
}

interface Base {
  items: Item[];
  tables: DiningTable[];
}

/** Handles a load's rejection: a stale failure is ignored; the latest one sets its error flag. */
function onFail(setError: (v: boolean) => void) {
  return (r: { current: boolean; error: unknown }) => {
    if (!r.current) return;
    console.error("[kitchen] load failed", r.error);
    setError(true);
  };
}

export function useKitchenOrders(opts: { onArrive?(orders: Order[]): void } = {}): {
  data: KitchenData | null;
  error: boolean;
  refresh(): Promise<void>;
} {
  const store = useStore();
  const bus = useBus();
  const [base, setBase] = useState<Base | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [baseError, setBaseError] = useState(false);
  const [ordersError, setOrdersError] = useState(false);
  // Menu/tables and orders reload independently, so each has its own latest-only guard.
  const [latestBase] = useState(createLatestOnly);
  const [latestOrders] = useState(createLatestOnly);
  /** Ids in the last applied order list; null until the first one (and again after demo.reset). */
  const known = useRef<Set<string> | null>(null);
  /** The latest batch of arrivals; a new object per batch, so the effect below runs once for each. */
  const [arrival, setArrival] = useState<{ orders: Order[] } | null>(null);

  const arrive = useEffectEvent((arrived: Order[]) => opts.onArrive?.(arrived));
  useEffect(() => {
    if (arrival) arrive(arrival.orders);
  }, [arrival]);

  const loadOrders = useCallback(
    (): Promise<void> =>
      latestOrders(() => store.listOrders({ statuses: [...KITCHEN_COLUMNS] })).then((r) => {
        if (!r.current) return;
        const arrived = newArrivals(known.current, r.value);
        known.current = new Set(r.value.map((o) => o.id));
        setOrders(r.value);
        setOrdersError(false);
        if (arrived.length > 0) setArrival({ orders: arrived });
      }, onFail(setOrdersError)),
    [latestOrders, store],
  );

  const loadBase = useCallback(
    (): Promise<void> =>
      latestBase(() => Promise.all([store.listItems(), store.listTables()])).then((r) => {
        if (!r.current) return;
        setBase({ items: r.value[0], tables: r.value[1] });
        setBaseError(false);
      }, onFail(setBaseError)),
    [latestBase, store],
  );

  const refresh = useCallback(async () => {
    await Promise.all([loadBase(), loadOrders()]);
  }, [loadBase, loadOrders]);

  useEffect(() => {
    // State is only set once the store answers (in the loads' promise callbacks).
    void refresh();
  }, [refresh]);

  const onEvent = useEffectEvent((e: AppEvent) => {
    if (e.type === "order.changed") {
      // Before the menu and tables have loaded, reload them too.
      void (base ? loadOrders() : refresh());
    } else if (e.type === "demo.reset") {
      // A reseeded board is a first load again: nothing on it is a new arrival.
      known.current = null;
      void refresh();
    }
  });
  useEffect(() => bus.subscribe((e) => onEvent(e)), [bus]);

  const data = useMemo(
    () => (base && orders ? { orders, items: base.items, tables: base.tables } : null),
    [base, orders],
  );
  return { data, error: baseError || ordersError, refresh };
}
