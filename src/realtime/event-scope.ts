// Which events one /api/events stream may see. Pure: the route passes in the session lookup.
// Staff see everything. A table (proved by its QR token) sees its own orders, the carts and
// bills of its own sessions, and catalog changes (they carry only a kind). demo.reset cannot
// happen in real mode and is never sent to a table.
import type { AppEvent } from "./events";

export type EventScope = { kind: "staff" } | { kind: "table"; tableId: string };

/** The table a session belongs to, or null for an unknown session. */
export type SessionTableLookup = (sessionId: string) => Promise<string | null>;

/** The per-filter session memo is cleared when it passes this many entries. */
export const SESSION_MEMO_MAX = 500;

export function createEventFilter(scope: EventScope, lookup: SessionTableLookup): (e: AppEvent) => Promise<boolean> {
  if (scope.kind === "staff") return async () => true;
  const { tableId } = scope;
  const memo = new Map<string, Promise<string | null>>();

  function tableOf(sessionId: string): Promise<string | null> {
    let hit = memo.get(sessionId);
    if (!hit) {
      if (memo.size >= SESSION_MEMO_MAX) memo.clear();
      // A failed lookup hides the event and is not remembered.
      hit = lookup(sessionId).catch(() => {
        memo.delete(sessionId);
        return null;
      });
      memo.set(sessionId, hit);
    }
    return hit;
  }

  return async (e) => {
    switch (e.type) {
      case "order.changed":
        return e.order.tableId === tableId;
      case "cart.changed":
      case "bill.changed":
        return (await tableOf(e.sessionId)) === tableId;
      case "catalog.changed":
        return true;
      case "demo.reset":
        return false;
    }
  };
}
