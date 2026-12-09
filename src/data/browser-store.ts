// Demo-mode DataStore: in memory, mirrored to localStorage, seeded from buildSeed.
// Touches no browser globals at import time; storage is resolved in the constructor.
import { isValidQty, isValidRemarks, normalizeDisplayName } from "@/domain/limits";
import { mytDayStart } from "@/domain/myt";
import { ACTIVE_ORDER_STATUSES, canTransition, formatOrderId } from "@/domain/order-status";
import { calcTotals } from "@/domain/pricing";
import { isPromoUsable, normalizePromoCode } from "@/domain/promo";
import { splitBill } from "@/domain/split";
import type {
  BillShare,
  CartLine,
  Category,
  DiningTable,
  Item,
  Order,
  OrderStatus,
  Participant,
  Promotion,
  SplitMethod,
  TableSession,
} from "@/domain/types";
import { publishSafely, type AppEvent, type EventBus } from "@/realtime/events";
import { buildSeed, type SeedData } from "./seed";
import { StoreError, splitOrThrow, type DataStore, type OrderFilter, type SessionView } from "./store";

// The key stays fixed across versions so old data is overwritten, not orphaned; the `version`
// field inside decides whether stored data is usable.
export const STORAGE_KEY = "ambatueeat:demo:v1";
const VERSION = 3;

interface DemoState extends SeedData {
  version: typeof VERSION;
  /** ISO time the seed was built. Data seeded on an earlier Malaysia-time day is replaced. */
  seededAt: string;
  sessions: TableSession[];
  participants: Participant[];
  cartLines: CartLine[];
  /** Kept in split order per order. */
  billShares: BillShare[];
}

export interface BrowserStoreOptions {
  /** Defaults to globalThis.localStorage when present; null keeps data in memory only. */
  storage?: Storage | null;
  now?: () => Date;
  /** Announces each successful write (demo mode: a BroadcastChannel bus shared by tabs). */
  bus?: EventBus;
}

const ARRAY_FIELDS = [
  "categories",
  "items",
  "tables",
  "promotions",
  "employees",
  "orders",
  "sessions",
  "participants",
  "cartLines",
  "billShares",
] as const;

function isDemoState(v: unknown): v is DemoState {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    s.version === VERSION &&
    typeof s.seededAt === "string" &&
    !Number.isNaN(Date.parse(s.seededAt)) &&
    Number.isInteger(s.nextOrderSeq) &&
    ARRAY_FIELDS.every((f) => Array.isArray(s[f]))
  );
}

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // Some browsers throw on access when storage is blocked.
    return null;
  }
}

function randomId(prefix: string): string {
  const c = globalThis.crypto;
  // randomUUID only exists in secure contexts; the demo may run over plain http on a LAN.
  const id =
    typeof c?.randomUUID === "function"
      ? c.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${id}`;
}

const clone = <T>(v: T): T => structuredClone(v);
const seqOf = (orderId: string) => Number(orderId.slice(2)) || 0;

export class BrowserStore implements DataStore {
  private readonly storage: Storage | null;
  private readonly now: () => Date;
  private readonly bus: EventBus | undefined;
  private state: DemoState;
  /** The raw string last read from or written to storage; lets reads skip re-parsing. */
  private lastRaw: string | null = null;
  /** Set when storage refuses a write; from then on the store runs in memory only. */
  private storageFailed = false;

  constructor(opts: BrowserStoreOptions = {}) {
    this.storage = opts.storage === undefined ? defaultStorage() : opts.storage;
    this.now = opts.now ?? (() => new Date());
    this.bus = opts.bus;
    this.state = this.freshState();
    this.load();
  }

  /** Throws away all demo data and starts again from the seed. */
  reset(): void {
    this.state = this.freshState();
    this.save();
    this.publish({ type: "demo.reset" });
  }

  /** Called only after a write succeeded and was persisted. */
  private publish(e: AppEvent): void {
    publishSafely(this.bus, e);
  }

  private publishOrder(order: Order): Order {
    this.publish({ type: "order.changed", order: clone(order) });
    return order;
  }

  // -------------------------------------------------------------------------
  // Persistence

  private freshState(): DemoState {
    const now = this.now();
    return {
      version: VERSION,
      seededAt: now.toISOString(),
      ...buildSeed(now),
      sessions: [],
      participants: [],
      cartLines: [],
      billShares: [],
    };
  }

  /**
   * Picks up the latest state, reseeding if it is unusable or was seeded on an earlier
   * Malaysia-time day (the seed's "today" orders would otherwise go stale overnight).
   */
  private load(): DemoState {
    this.readStorage();
    if (mytDayStart(Date.parse(this.state.seededAt)) < mytDayStart(this.now().getTime())) {
      this.state = this.freshState();
      this.save();
      this.publish({ type: "demo.reset" });
    }
    return this.state;
  }

  /** Replaces this.state with storage's copy when another tab wrote one; reseeds unusable data. */
  private readStorage(): void {
    if (!this.storage || this.storageFailed) return;
    let raw: string | null = null;
    try {
      raw = this.storage.getItem(STORAGE_KEY);
    } catch {
      return;
    }
    if (raw !== null && raw === this.lastRaw) return;
    let parsed: unknown = null;
    if (raw !== null) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }
    if (isDemoState(parsed)) {
      this.state = parsed;
      this.lastRaw = raw;
    } else {
      // Missing, corrupt or from an older version: start from the seed.
      this.state = this.freshState();
      this.save();
    }
  }

  private save(): void {
    if (!this.storage || this.storageFailed) return;
    const raw = JSON.stringify(this.state);
    try {
      this.storage.setItem(STORAGE_KEY, raw);
      this.lastRaw = raw;
    } catch {
      // Quota or privacy mode: keep going in memory rather than reseeding on the next read.
      this.storageFailed = true;
    }
  }

  /** Runs a write against the latest state and persists it. */
  private write<T>(fn: (s: DemoState) => T): T {
    const result = fn(this.load());
    this.save();
    return result;
  }

  // -------------------------------------------------------------------------
  // Lookups (on a given state)

  private sessionOf(s: DemoState, sessionId: string): TableSession {
    const session = s.sessions.find((x) => x.id === sessionId);
    if (!session) throw new StoreError("NOT_FOUND", `session ${sessionId}`);
    return session;
  }

  /** A session that can still be written to. */
  private openSessionOf(s: DemoState, sessionId: string): TableSession {
    const session = this.sessionOf(s, sessionId);
    if (session.closedAt !== null) throw new StoreError("SESSION_CLOSED", `session ${sessionId}`);
    return session;
  }

  private orderOf(s: DemoState, orderId: string): Order {
    const order = s.orders.find((o) => o.id === orderId);
    if (!order) throw new StoreError("NOT_FOUND", `order ${orderId}`);
    return order;
  }

  private promoByCode(s: DemoState, code: string): Promotion | null {
    const wanted = normalizePromoCode(code);
    return s.promotions.find((p) => normalizePromoCode(p.code) === wanted) ?? null;
  }

  private setTableStatus(s: DemoState, tableId: string, status: DiningTable["status"]): void {
    const table = s.tables.find((t) => t.id === tableId);
    if (table) table.status = status;
  }

  // -------------------------------------------------------------------------
  // DataStore

  async listCategories(): Promise<Category[]> {
    return clone([...this.load().categories].sort((a, b) => a.sortOrder - b.sortOrder));
  }

  async listItems(): Promise<Item[]> {
    return clone(this.load().items);
  }

  async setItemAvailable(itemId: string, available: boolean): Promise<void> {
    this.write((s) => {
      const item = s.items.find((i) => i.id === itemId);
      if (!item) throw new StoreError("NOT_FOUND", `item ${itemId}`);
      item.available = available;
    });
  }

  async listTables(): Promise<DiningTable[]> {
    return clone(this.load().tables);
  }

  async getTableByToken(token: string): Promise<DiningTable | null> {
    const table = this.load().tables.find((t) => t.qrToken === token);
    return table ? clone(table) : null;
  }

  async openSession(tableId: string): Promise<TableSession> {
    return this.write((s) => {
      if (!s.tables.some((t) => t.id === tableId)) throw new StoreError("NOT_FOUND", `table ${tableId}`);
      let session = s.sessions.find((x) => x.tableId === tableId && x.closedAt === null);
      if (!session) {
        session = { id: randomId("sess"), tableId, openedAt: this.now().toISOString(), closedAt: null };
        s.sessions.push(session);
      }
      return clone(session);
    });
  }

  async joinSession(sessionId: string, displayName: string): Promise<Participant> {
    const name = normalizeDisplayName(displayName);
    if (name === null) throw new StoreError("BAD_REQUEST", "displayName must be 1-40 characters");
    const participant = this.write((s) => {
      this.openSessionOf(s, sessionId);
      const participant: Participant = { id: randomId("part"), sessionId, displayName: name };
      s.participants.push(participant);
      return clone(participant);
    });
    this.publish({ type: "cart.changed", sessionId });
    return participant;
  }

  async getSession(sessionId: string): Promise<SessionView> {
    const s = this.load();
    const session = this.sessionOf(s, sessionId);
    return clone({
      session,
      participants: s.participants.filter((p) => p.sessionId === sessionId),
      lines: s.cartLines.filter((l) => l.sessionId === sessionId),
    });
  }

  async setCartLine(
    sessionId: string,
    participantId: string,
    itemId: string,
    qty: number,
    remarks?: string,
  ): Promise<void> {
    if (!isValidQty(qty)) throw new StoreError("BAD_REQUEST", "qty must be a whole number 0-99");
    if (!isValidRemarks(remarks)) throw new StoreError("BAD_REQUEST", "remarks too long");
    this.write((s) => {
      this.openSessionOf(s, sessionId);
      if (!s.participants.some((p) => p.id === participantId && p.sessionId === sessionId))
        throw new StoreError("NOT_FOUND", `participant ${participantId}`);
      const item = s.items.find((i) => i.id === itemId);
      if (!item) throw new StoreError("NOT_FOUND", `item ${itemId}`);

      const idx = s.cartLines.findIndex(
        (l) => l.sessionId === sessionId && l.participantId === participantId && l.itemId === itemId,
      );
      if (qty === 0) {
        if (idx >= 0) s.cartLines.splice(idx, 1);
        return;
      }
      if (!item.available) throw new StoreError("ITEM_UNAVAILABLE", `item ${itemId}`);
      if (idx >= 0) {
        const line = s.cartLines[idx];
        line.qty = qty;
        if (remarks !== undefined) line.remarks = remarks;
      } else {
        s.cartLines.push({ sessionId, participantId, itemId, qty, remarks: remarks ?? "" });
      }
    });
    this.publish({ type: "cart.changed", sessionId });
  }

  async findPromo(code: string): Promise<Promotion | null> {
    const promo = this.promoByCode(this.load(), code);
    return promo ? clone(promo) : null;
  }

  async createOrder(sessionId: string, promoCode?: string): Promise<Order> {
    const order = this.write((s) => {
      const session = this.openSessionOf(s, sessionId);
      const lines = s.cartLines.filter((l) => l.sessionId === sessionId);
      if (lines.length === 0) throw new StoreError("EMPTY_CART");

      const now = this.now();
      let promo: Promotion | null = null;
      if (promoCode !== undefined && promoCode.trim() !== "") {
        promo = this.promoByCode(s, promoCode);
        if (!isPromoUsable(promo, now)) throw new StoreError("PROMO_INVALID", promoCode);
      }

      const items = lines.map((l) => {
        const item = s.items.find((i) => i.id === l.itemId);
        if (!item) throw new StoreError("NOT_FOUND", `item ${l.itemId}`);
        if (!item.available) throw new StoreError("ITEM_UNAVAILABLE", `item ${l.itemId}`);
        return {
          itemId: l.itemId,
          participantId: l.participantId,
          qty: l.qty,
          unitPriceSen: item.priceSen,
          remarks: l.remarks,
        };
      });

      const order: Order = {
        id: formatOrderId(s.nextOrderSeq),
        tableId: session.tableId,
        sessionId,
        status: "PendingPayment",
        promoId: promo?.id ?? null,
        items,
        ...calcTotals(items, promo?.percent ?? null),
        createdAt: now.toISOString(),
        paidAt: null,
        cookingAt: null,
        readyAt: null,
        servedAt: null,
        cancelledAt: null,
      };
      s.nextOrderSeq++;
      s.orders.push(order);
      s.cartLines = s.cartLines.filter((l) => l.sessionId !== sessionId);
      return clone(order);
    });
    return this.publishOrder(order);
  }

  async markOrderPaid(orderId: string): Promise<Order> {
    const order = this.write((s) => {
      const order = this.orderOf(s, orderId);
      if (order.status !== "PendingPayment") throw new StoreError("BAD_TRANSITION", `${order.status} -> paid`);
      this.requireSharesPaid(s, order);
      this.applyTransition(s, order, "New");
      return clone(order);
    });
    return this.publishOrder(order);
  }

  async updateOrderStatus(orderId: string, to: OrderStatus): Promise<Order> {
    const order = this.write((s) => {
      const order = this.orderOf(s, orderId);
      this.applyTransition(s, order, to);
      return clone(order);
    });
    return this.publishOrder(order);
  }

  /** Pay before cooking: an order with shares reaches New only once every share is paid. */
  private requireSharesPaid(s: DemoState, order: Order): void {
    if (s.billShares.some((b) => b.orderId === order.id && b.paidAt === null))
      throw new StoreError("SHARES_UNPAID", `order ${order.id}`);
  }

  /** Validates and applies a status change, with its timestamp and table/session side effects. */
  private applyTransition(s: DemoState, order: Order, to: OrderStatus): void {
    if (!canTransition(order.status, to)) throw new StoreError("BAD_TRANSITION", `${order.status} -> ${to}`);
    if (to === "New") this.requireSharesPaid(s, order);
    const at = this.now().toISOString();
    order.status = to;
    switch (to) {
      case "New":
        order.paidAt = at;
        this.setTableStatus(s, order.tableId, "Occupied");
        break;
      case "Cooking":
        order.cookingAt = at;
        break;
      case "Ready":
        order.readyAt = at;
        break;
      case "Served":
        order.servedAt = at;
        this.releaseTableIfIdle(s, order, at);
        break;
      case "Cancelled":
        order.cancelledAt = at;
        this.releaseTableIfIdle(s, order, at);
        break;
    }
  }

  /** After an order ends: frees the table and closes its session unless another order there is still active. */
  private releaseTableIfIdle(s: DemoState, order: Order, at: string): void {
    const busy = s.orders.some(
      (o) => o.id !== order.id && o.tableId === order.tableId && ACTIVE_ORDER_STATUSES.includes(o.status),
    );
    if (busy) return;
    this.setTableStatus(s, order.tableId, "Available");
    const session = order.sessionId ? s.sessions.find((x) => x.id === order.sessionId) : undefined;
    if (session && session.closedAt === null) session.closedAt = at;
  }

  async getOrder(orderId: string): Promise<Order | null> {
    const order = this.load().orders.find((o) => o.id === orderId);
    return order ? clone(order) : null;
  }

  async listOrders(filter: OrderFilter = {}): Promise<Order[]> {
    const { statuses, since, sessionId } = filter;
    const sinceMs = since === undefined ? null : Date.parse(since);
    const result = this.load().orders.filter(
      (o) =>
        (!statuses || statuses.includes(o.status)) &&
        (sessionId === undefined || o.sessionId === sessionId) &&
        (sinceMs === null || Date.parse(o.createdAt) >= sinceMs),
    );
    result.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || seqOf(b.id) - seqOf(a.id));
    return clone(result);
  }

  async setBillShares(orderId: string, method: SplitMethod, payerId?: string): Promise<BillShare[]> {
    const { shares, sessionId, settled } = this.write((s) => {
      const order = this.orderOf(s, orderId);
      if (order.status !== "PendingPayment") throw new StoreError("BAD_TRANSITION", `${order.status} -> split`);
      const existing = s.billShares.filter((b) => b.orderId === orderId);
      // A 0-sen share, paid by nobody, does not lock the split. (Real mode also locks it once a share
      // has a ToyyibPay bill; demo mode has no bill codes.)
      if (existing.some((b) => b.paidAt !== null && b.amountSen > 0))
        throw new StoreError("SPLIT_LOCKED", `order ${orderId}`);
      const sessionId = order.sessionId;
      if (sessionId === null) throw new StoreError("BAD_REQUEST", `order ${orderId} has no session`);
      const participants = s.participants.filter((p) => p.sessionId === sessionId);
      const amounts = splitOrThrow(() => splitBill(order, method, participants, payerId));
      const at = this.now().toISOString();
      const shares: BillShare[] = amounts.map((a) => ({
        id: randomId("share"),
        orderId,
        participantId: a.participantId,
        amountSen: a.amountSen,
        method,
        // Nothing to pay: a 0-sen share is paid as soon as it exists.
        paidAt: a.amountSen === 0 ? at : null,
      }));
      s.billShares = [...s.billShares.filter((b) => b.orderId !== orderId), ...shares];
      // Every share was 0 sen (a free order): it goes to the kitchen like any paid order.
      const settled = shares.every((b) => b.paidAt !== null);
      if (settled) this.applyTransition(s, order, "New");
      return { shares: clone(shares), sessionId, settled: settled ? clone(order) : null };
    });
    this.publish({ type: "bill.changed", orderId, sessionId });
    if (settled) this.publishOrder(settled);
    return shares;
  }

  async listBillShares(orderId: string): Promise<BillShare[]> {
    const s = this.load();
    this.orderOf(s, orderId);
    return clone(s.billShares.filter((b) => b.orderId === orderId));
  }

  async payBillShare(shareId: string): Promise<{ share: BillShare; order: Order }> {
    const result = this.write((s) => {
      const share = s.billShares.find((b) => b.id === shareId);
      if (!share) throw new StoreError("NOT_FOUND", `share ${shareId}`);
      const order = this.orderOf(s, share.orderId);
      if (share.paidAt !== null) throw new StoreError("BAD_TRANSITION", `share ${shareId} already paid`);
      if (order.status !== "PendingPayment") throw new StoreError("BAD_TRANSITION", `${order.status} -> paid`);
      share.paidAt = this.now().toISOString();
      const settled = !s.billShares.some((b) => b.orderId === order.id && b.paidAt === null);
      if (settled) this.applyTransition(s, order, "New");
      return { share: clone(share), order: clone(order), settled };
    });
    const { share, order, settled } = result;
    // sessionId is never null here: setBillShares refuses orders without a session.
    this.publish({ type: "bill.changed", orderId: order.id, sessionId: order.sessionId ?? "" });
    if (settled) this.publishOrder(order);
    return { share, order };
  }
}

