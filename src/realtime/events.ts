// Events announced after store writes, and the bus they travel on.
// Demo mode: createBrowserBus (BroadcastChannel across tabs). Real mode: serverBus on
// the server, streamed to browsers by /api/events and read there with createSseBus.
import type { Order } from "@/domain/types";

export type AppEvent =
  | { type: "order.changed"; order: Order }
  | { type: "cart.changed"; sessionId: string }
  /** An order's bill shares were split again or one was paid. */
  | { type: "bill.changed"; orderId: string; sessionId: string }
  /** An admin write changed the menu, tables, promotions or staff. */
  | { type: "catalog.changed"; kind: CatalogKind }
  | { type: "demo.reset" };

export const CATALOG_KINDS = ["menu", "tables", "promotions", "staff"] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

export type AppEventListener = (e: AppEvent) => void;

export interface EventBus {
  publish(e: AppEvent): void;
  /** Returns an unsubscribe function; calling it more than once is harmless. */
  subscribe(fn: AppEventListener): () => void;
}

/** Shape check for events that arrive from outside this process (BroadcastChannel, SSE). */
export function isAppEvent(v: unknown): v is AppEvent {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  switch (e.type) {
    case "order.changed":
      return typeof e.order === "object" && e.order !== null;
    case "cart.changed":
      return typeof e.sessionId === "string";
    case "bill.changed":
      return typeof e.orderId === "string" && typeof e.sessionId === "string";
    case "catalog.changed":
      return (CATALOG_KINDS as readonly unknown[]).includes(e.kind);
    case "demo.reset":
      return true;
    default:
      return false;
  }
}

function reportListenerError(err: unknown): void {
  console.error("[realtime] event listener failed", err);
}

/**
 * A set of listeners. Each subscribe is its own entry (the same function may be
 * subscribed twice), and one throwing listener does not stop the others.
 */
export function createListenerSet() {
  const entries = new Set<{ fn: AppEventListener }>();
  return {
    get size() {
      return entries.size;
    },
    add(fn: AppEventListener): () => void {
      const entry = { fn };
      entries.add(entry);
      return () => {
        entries.delete(entry);
      };
    },
    emit(e: AppEvent): void {
      // Snapshot, so listeners that unsubscribe during delivery do not skip others.
      for (const entry of [...entries]) {
        try {
          entry.fn(e);
        } catch (err) {
          reportListenerError(err);
        }
      }
    },
    clear(): void {
      entries.clear();
    },
  };
}

/** Stores call this after a successful write: a failing bus must not turn a committed write into an error. */
export function publishSafely(bus: EventBus | undefined, e: AppEvent): void {
  if (!bus) return;
  try {
    bus.publish(e);
  } catch (err) {
    console.error("[realtime] publish failed", err);
  }
}
