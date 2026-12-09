"use client";
// Moves orders along the kitchen flow. One move per order at a time: a synchronous ref guard stops
// a double tap, and `pending` disables the button. A move another screen already made
// (BAD_TRANSITION / NOT_FOUND) just refreshes the board; anything else also raises `error`.
import { useCallback, useRef, useState } from "react";
import { isStoreError } from "@/data/store";
import { useStore } from "@/data/store-provider";
import { nextKitchenStatus } from "@/domain/order-status";
import type { Order, OrderStatus } from "@/domain/types";

export function useKitchenActions(refresh: () => Promise<void>): {
  pending: ReadonlySet<string>;
  advance(order: Order): Promise<void>;
  cancel(order: Order): Promise<void>;
  error: boolean;
  dismissError(): void;
} {
  const store = useStore();
  const pendingRef = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const [error, setError] = useState(false);

  const move = useCallback(
    async (order: Order, to: OrderStatus | null) => {
      if (to === null || pendingRef.current.has(order.id)) return;
      pendingRef.current.add(order.id);
      setPending(new Set(pendingRef.current));
      try {
        try {
          await store.updateOrderStatus(order.id, to);
        } catch (e) {
          if (!isStoreError(e, "BAD_TRANSITION") && !isStoreError(e, "NOT_FOUND")) {
            console.error("[kitchen] order move failed", e);
            setError(true);
          }
        }
        // The bus announces a successful move too; refreshing here also covers a stale screen.
        await refresh();
      } finally {
        pendingRef.current.delete(order.id);
        setPending(new Set(pendingRef.current));
      }
    },
    [refresh, store],
  );

  const advance = useCallback((order: Order) => move(order, nextKitchenStatus(order.status)), [move]);
  const cancel = useCallback((order: Order) => move(order, "Cancelled"), [move]);
  const dismissError = useCallback(() => setError(false), []);

  return { pending, advance, cancel, error, dismissError };
}
