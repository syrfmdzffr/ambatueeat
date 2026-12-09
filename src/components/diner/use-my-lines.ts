"use client";
// Writes to my own cart lines, shared by the menu and the cart. Taps show at once (the pending
// quantity), writes for one item run in tap order, and errors become a notice.
import { useRef, useState } from "react";
import { isStoreError } from "@/data/store";
import { useDiner } from "./diner-context";

export type DinerNotice =
  | { kind: "soldOut"; itemId: string }
  | { kind: "taken" }
  | { kind: "generic" }
  | null;

export function useMyLines() {
  const { view, me, run, refresh } = useDiner();
  /** Quantities tapped but not yet saved, by item id, so quick taps count from what is shown. */
  const [pending, setPending] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState<DinerNotice>(null);
  const queues = useRef(new Map<string, Promise<void>>());

  const saved = new Map(view.lines.filter((l) => l.participantId === me.id).map((l) => [l.itemId, l.qty]));

  /** What to show as my quantity of an item. */
  function qtyOf(itemId: string): number {
    return pending[itemId] ?? saved.get(itemId) ?? 0;
  }

  /**
   * Sets my line. `remarks` undefined keeps the line's existing remarks.
   * Resolves once the write and the refresh after it are done (never rejects).
   */
  function setLine(itemId: string, qty: number, remarks?: string): Promise<void> {
    setNotice(null);
    setPending((p) => ({ ...p, [itemId]: qty }));
    const sessionId = view.session.id;
    const next = (queues.current.get(itemId) ?? Promise.resolve()).then(async () => {
      try {
        await run((s) => s.setCartLine(sessionId, me.id, itemId, qty, remarks));
        await refresh();
        setPending((p) => (p[itemId] === qty ? withoutKey(p, itemId) : p));
      } catch (err) {
        setPending((p) => withoutKey(p, itemId));
        if (isStoreError(err, "SESSION_CLOSED")) return; // the shell shows the session-ended screen
        setNotice(isStoreError(err, "ITEM_UNAVAILABLE") ? { kind: "soldOut", itemId } : { kind: "generic" });
        await refresh().catch(() => undefined);
      }
    });
    queues.current.set(itemId, next);
    return next;
  }

  return { qtyOf, setLine, notice, setNotice };
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}
