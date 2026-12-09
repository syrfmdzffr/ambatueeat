// Demo mode only: two simulated friends, Zahid and Nabil, share the demo table with the visitor.
// They join the table's session with a dish or two in the cart, and pay their bill shares a
// moment after the real diner pays theirs, so the whole flow finishes from one phone.
import { isStoreError, type DataStore } from "@/data/store";
import type { BillShare, Participant } from "@/domain/types";
import type { EventBus } from "@/realtime/events";

export const DEMO_TABLE_ID = "table-4";
export const CO_DINERS = ["Zahid", "Nabil"] as const;

type CoDinerName = (typeof CO_DINERS)[number];

const CO_DINER_LINES: Record<CoDinerName, [itemId: string, qty: number][]> = {
  Zahid: [
    ["item-nasi-lemak-ayam", 1],
    ["item-teh-tarik", 1],
  ],
  Nabil: [["item-nasi-lemak-ayam", 1]],
};

/** Where the co-diners' participant ids are remembered, per session. */
export interface CoDinerIdStore {
  get(sessionId: string): string[] | null;
  set(sessionId: string, ids: string[]): void;
}

export const CO_DINER_IDS_KEY = (sessionId: string) => `ambatueeat:co-diners:${sessionId}`;

/** Ids kept in memory only (tests, or when localStorage is unavailable). */
export function memoryCoDinerIds(): CoDinerIdStore {
  const ids = new Map<string, string[]>();
  return { get: (sessionId) => ids.get(sessionId) ?? null, set: (sessionId, v) => void ids.set(sessionId, [...v]) };
}

/** localStorage (shared by the demo's tabs, like the demo data), falling back to memory. */
function localCoDinerIds(): CoDinerIdStore {
  const fallback = memoryCoDinerIds();
  return {
    get(sessionId) {
      try {
        const raw = localStorage.getItem(CO_DINER_IDS_KEY(sessionId));
        const v: unknown = raw === null ? null : JSON.parse(raw);
        if (Array.isArray(v) && v.every((x) => typeof x === "string")) return v;
      } catch {
        // Unavailable or corrupt: use the in-memory copy.
      }
      return fallback.get(sessionId);
    },
    set(sessionId, ids) {
      fallback.set(sessionId, ids);
      try {
        localStorage.setItem(CO_DINER_IDS_KEY(sessionId), JSON.stringify(ids));
      } catch {
        // Kept in memory for this visit.
      }
    },
  };
}

const defaultIds = localCoDinerIds();

/** The session's simulated co-diners' participant ids, in CO_DINERS order; [] when none. */
export function rememberedCoDinerIds(sessionId: string, ids: CoDinerIdStore = defaultIds): string[] {
  return ids.get(sessionId) ?? [];
}

/** ensureCoDiners' seedings still running, by store then session id. */
const inFlight = new WeakMap<DataStore, Map<string, Promise<Participant[]>>>();

/**
 * Joins any co-diner missing from the session and gives each newly joined one their lines
 * (Zahid: Nasi Lemak Ayam 1 + Teh Tarik 1; Nabil: Nasi Lemak Ayam 1). Idempotent: the co-diners
 * are known by the participant ids remembered in `ids`, never by name, so a real diner called
 * Zahid is never mistaken for one. Concurrent calls for one store and session share one seeding.
 * Returns the co-diners in CO_DINERS order. A sold-out dish is left out of their lines.
 */
export function ensureCoDiners(
  store: DataStore,
  sessionId: string,
  ids: CoDinerIdStore = defaultIds,
): Promise<Participant[]> {
  // Single flight per store and session: React StrictMode runs the diner's load effect twice at
  // once in dev, and two seedings racing would each see no co-diners yet and both join them.
  const running = inFlight.get(store) ?? new Map<string, Promise<Participant[]>>();
  inFlight.set(store, running);
  const pending = running.get(sessionId);
  if (pending) return pending;
  const seeding = seedCoDiners(store, sessionId, ids).finally(() => running.delete(sessionId));
  running.set(sessionId, seeding);
  return seeding;
}

async function seedCoDiners(store: DataStore, sessionId: string, ids: CoDinerIdStore): Promise<Participant[]> {
  const { participants } = await store.getSession(sessionId);
  const remembered = ids.get(sessionId) ?? [];
  const result: Participant[] = [];
  for (const [i, name] of CO_DINERS.entries()) {
    const existing = participants.find((p) => p.id === remembered[i]);
    if (existing) {
      result.push(existing);
      continue;
    }
    const joined = await store.joinSession(sessionId, name);
    for (const [itemId, qty] of CO_DINER_LINES[name]) {
      try {
        await store.setCartLine(sessionId, joined.id, itemId, qty);
      } catch (err) {
        if (!isStoreError(err, "ITEM_UNAVAILABLE")) throw err;
      }
    }
    result.push(joined);
  }
  ids.set(sessionId, result.map((p) => p.id));
  return result;
}

/** Runs fn after ms; returns a cancel function. */
export type Schedule = (fn: () => void, ms: number) => () => void;

const timeoutSchedule: Schedule = (fn, ms) => {
  const id = setTimeout(fn, ms);
  return () => clearTimeout(id);
};

export interface CoDinerAutoPayOptions {
  store: DataStore;
  bus: EventBus;
  sessionId: string;
  /** The simulated co-diners' participant ids (from ensureCoDiners); nobody else is ever auto-paid. */
  coDinerIds: readonly string[];
  /** Default 2500. */
  delayMs?: number;
  /** Default: setTimeout. */
  schedule?: Schedule;
}

/**
 * Pays co-diner shares delayMs after a non-co-diner share in the same order is paid
 * (or at once-plus-delay when the order has no non-co-diner share). Returns stop().
 * Checks the session's unpaid orders at start, then on each of its bill.changed events.
 */
export function startCoDinerAutoPay({
  store,
  bus,
  sessionId,
  coDinerIds: ids,
  delayMs = 2500,
  schedule = timeoutSchedule,
}: CoDinerAutoPayOptions): () => void {
  let stopped = false;
  const coDinerIds = new Set(ids);
  /** Scheduled payments by share id, with the order they belong to. */
  const pending = new Map<string, { orderId: string; cancel: () => void }>();

  function cancelStale(orderId: string, current: BillShare[]) {
    const live = new Set(current.filter((s) => s.paidAt === null).map((s) => s.id));
    for (const [shareId, p] of pending) {
      if (p.orderId === orderId && !live.has(shareId)) {
        p.cancel();
        pending.delete(shareId);
      }
    }
  }

  async function check(orderId: string) {
    const shares = await store.listBillShares(orderId);
    if (stopped) return;
    cancelStale(orderId, shares);
    const others = shares.filter((s) => !coDinerIds.has(s.participantId));
    // Co-diners wait for the real diner: the split stays changeable until someone commits.
    if (others.length > 0 && !others.some((s) => s.paidAt !== null)) return;
    for (const share of shares) {
      if (!coDinerIds.has(share.participantId) || share.paidAt !== null || pending.has(share.id)) continue;
      const cancel = schedule(() => {
        pending.delete(share.id);
        if (stopped) return;
        store.payBillShare(share.id).catch(swallowExpected);
      }, delayMs);
      pending.set(share.id, { orderId, cancel });
    }
  }

  const run = (orderId: string) => {
    check(orderId).catch(swallowExpected);
  };

  const unsubscribe = bus.subscribe((e) => {
    if (stopped || e.type !== "bill.changed" || e.sessionId !== sessionId) return;
    run(e.orderId);
  });

  store
    .listOrders({ sessionId, statuses: ["PendingPayment"] })
    .then((orders) => {
      if (!stopped) for (const o of orders) run(o.id);
    })
    .catch(swallowExpected);

  return () => {
    if (stopped) return;
    stopped = true;
    unsubscribe();
    for (const p of pending.values()) p.cancel();
    pending.clear();
  };
}

/**
 * NOT_FOUND (the order was split again) and BAD_TRANSITION (another tab paid first, or the order
 * moved on) are expected races. Anything else is logged and dropped: the demo carries on.
 */
function swallowExpected(err: unknown) {
  if (isStoreError(err, "NOT_FOUND") || isStoreError(err, "BAD_TRANSITION")) return;
  console.error("[demo] co-diner payment failed", err);
}
