// Real-mode DataStore over Prisma + SQLite. Behaves exactly like BrowserStore
// (the shared contract in store.contract.ts runs against both). Server-only.
import { itemInputOf } from "@/domain/admin-input";
import { isValidQty, isValidRemarks, normalizeDisplayName } from "@/domain/limits";
import { ACTIVE_ORDER_STATUSES, canTransition, formatOrderId } from "@/domain/order-status";
import { calcTotals } from "@/domain/pricing";
import { isPromoUsable, normalizePromoCode } from "@/domain/promo";
import { splitBill } from "@/domain/split";
import type {
  BillShare,
  CartLine,
  Category,
  DiningTable,
  Employee,
  Item,
  Order,
  OrderStatus,
  Participant,
  Promotion,
  SplitMethod,
  TableSession,
} from "@/domain/types";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { publishSafely, type AppEvent, type EventBus } from "@/realtime/events";
import { serverBus } from "@/realtime/server-bus";
import { buildSeed } from "./seed";
import type { PaymentRefStore } from "./server-store";
import {
  StoreError,
  splitOrThrow,
  type DataStore,
  type OrderFilter,
  type OrderPage,
  type SessionView,
} from "./store";

type Tx = Prisma.TransactionClient;

export interface PrismaStoreOptions {
  now?: () => Date;
  /** Where committed writes are announced. Defaults to the process-wide serverBus (streamed by /api/events). */
  bus?: EventBus;
}

// ---------------------------------------------------------------------------
// Row -> domain mapping. Extra columns (position, seq, joinedAt, ...) are dropped here.

const iso = (d: Date) => d.toISOString();
const isoOrNull = (d: Date | null) => (d ? d.toISOString() : null);

type ItemRow = Prisma.ItemGetPayload<object>;
type TableRow = Prisma.DiningTableGetPayload<object>;
type SessionRow = Prisma.TableSessionGetPayload<object>;
type ParticipantRow = Prisma.ParticipantGetPayload<object>;
type CartLineRow = Prisma.CartLineGetPayload<object>;
type PromotionRow = Prisma.PromotionGetPayload<object>;
type BillShareRow = Prisma.BillShareGetPayload<object>;
const orderInclude = { items: { orderBy: { position: "asc" } } } as const;
type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

function parseAllergens(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function toItem(r: ItemRow): Item {
  return {
    id: r.id,
    categoryId: r.categoryId,
    nameEn: r.nameEn,
    nameBm: r.nameBm,
    descEn: r.descEn,
    descBm: r.descBm,
    priceSen: r.priceSen,
    imageUrl: r.imageUrl,
    halal: r.halal,
    spiceLevel: r.spiceLevel as Item["spiceLevel"],
    allergens: parseAllergens(r.allergens),
    prepTargetMin: r.prepTargetMin,
    available: r.available,
    // TODO(plan 4 task 3): read the archived column.
    archived: false,
  };
}

// TODO(plan 4 task 3): read the archived column.
const toTable = (r: TableRow): DiningTable => ({
  id: r.id,
  name: r.name,
  qrToken: r.qrToken,
  status: r.status,
  archived: false,
});

const toSession = (r: SessionRow): TableSession => ({
  id: r.id,
  tableId: r.tableId,
  openedAt: iso(r.openedAt),
  closedAt: isoOrNull(r.closedAt),
});

const toParticipant = (r: ParticipantRow): Participant => ({
  id: r.id,
  sessionId: r.sessionId,
  displayName: r.displayName,
});

const toCartLine = (r: CartLineRow): CartLine => ({
  sessionId: r.sessionId,
  participantId: r.participantId,
  itemId: r.itemId,
  qty: r.qty,
  remarks: r.remarks,
});

const toPromotion = (r: PromotionRow): Promotion => ({
  id: r.id,
  code: r.code,
  percent: r.percent,
  validFrom: iso(r.validFrom),
  validTo: iso(r.validTo),
  active: r.active,
});

function toOrder(r: OrderRow): Order {
  return {
    id: r.id,
    tableId: r.tableId,
    sessionId: r.sessionId,
    status: r.status,
    promoId: r.promoId,
    items: r.items.map((i) => ({
      itemId: i.itemId,
      participantId: i.participantId,
      qty: i.qty,
      unitPriceSen: i.unitPriceSen,
      remarks: i.remarks,
    })),
    subtotalSen: r.subtotalSen,
    serviceSen: r.serviceSen,
    discountSen: r.discountSen,
    totalSen: r.totalSen,
    createdAt: iso(r.createdAt),
    paidAt: isoOrNull(r.paidAt),
    cookingAt: isoOrNull(r.cookingAt),
    readyAt: isoOrNull(r.readyAt),
    servedAt: isoOrNull(r.servedAt),
    cancelledAt: isoOrNull(r.cancelledAt),
  };
}

const toBillShare = (r: BillShareRow): BillShare => ({
  id: r.id,
  orderId: r.orderId,
  participantId: r.participantId,
  amountSen: r.amountSen,
  method: r.method,
  paidAt: isoOrNull(r.paidAt),
});

const shareOrder = [{ position: "asc" }, { id: "asc" }] as const;

const seqOf = (orderId: string) => Number(orderId.slice(2)) || 0;

function randomId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID()}`;
}

// ---------------------------------------------------------------------------
// Seeding

/**
 * Replaces everything in the database with buildSeed(now). Used by `npm run seed`
 * and by the tests. Runs in one transaction.
 */
export async function seedDatabase(prisma: PrismaClient, now: Date): Promise<void> {
  const seed = buildSeed(now);
  await prisma.$transaction(
    async (tx) => {
      // Children first, so foreign keys never point at missing rows.
      await tx.billShare.deleteMany();
      await tx.orderItem.deleteMany();
      await tx.order.deleteMany();
      await tx.cartLine.deleteMany();
      await tx.participant.deleteMany();
      await tx.tableSession.deleteMany();
      await tx.item.deleteMany();
      await tx.category.deleteMany();
      await tx.diningTable.deleteMany();
      await tx.promotion.deleteMany();
      await tx.employee.deleteMany();
      await tx.orderSeq.deleteMany();

      await tx.category.createMany({ data: seed.categories });
      await tx.item.createMany({
        // TODO(plan 4 task 3): store archived once the column exists.
        data: seed.items.map((i, position) => ({
          ...itemInputOf(i),
          id: i.id,
          position,
          allergens: JSON.stringify(i.allergens),
        })),
      });
      await tx.diningTable.createMany({
        data: seed.tables.map((t, position) => ({ id: t.id, name: t.name, qrToken: t.qrToken, status: t.status, position })),
      });
      await tx.promotion.createMany({
        data: seed.promotions.map((p) => ({ ...p, validFrom: new Date(p.validFrom), validTo: new Date(p.validTo) })),
      });
      await tx.employee.createMany({ data: seed.employees });
      await tx.order.createMany({
        data: seed.orders.map((o) => ({
          id: o.id,
          seq: seqOf(o.id),
          tableId: o.tableId,
          sessionId: o.sessionId,
          status: o.status,
          promoId: o.promoId,
          subtotalSen: o.subtotalSen,
          serviceSen: o.serviceSen,
          discountSen: o.discountSen,
          totalSen: o.totalSen,
          createdAt: new Date(o.createdAt),
          paidAt: o.paidAt ? new Date(o.paidAt) : null,
          cookingAt: o.cookingAt ? new Date(o.cookingAt) : null,
          readyAt: o.readyAt ? new Date(o.readyAt) : null,
          servedAt: o.servedAt ? new Date(o.servedAt) : null,
          cancelledAt: o.cancelledAt ? new Date(o.cancelledAt) : null,
        })),
      });
      await tx.orderItem.createMany({
        data: seed.orders.flatMap((o) => o.items.map((i, position) => ({ ...i, orderId: o.id, position }))),
      });
      await tx.orderSeq.create({ data: { id: 1, next: seed.nextOrderSeq } });
    },
    { timeout: 60_000 },
  );
}

// ---------------------------------------------------------------------------
// Store

export class PrismaStore implements DataStore, PaymentRefStore {
  private readonly now: () => Date;
  private readonly bus: EventBus;

  constructor(
    private readonly prisma: PrismaClient,
    opts: PrismaStoreOptions = {},
  ) {
    this.now = opts.now ?? (() => new Date());
    this.bus = opts.bus ?? serverBus;
  }

  /** Called only after the write's transaction committed. */
  private publish(e: AppEvent): void {
    publishSafely(this.bus, e);
  }

  private publishOrder(order: Order): Order {
    // Subscribers get their own copy, so none can change what the caller receives.
    this.publish({ type: "order.changed", order: structuredClone(order) });
    return order;
  }

  async listCategories(): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
    return rows.map(({ id, nameEn, nameBm, sortOrder }) => ({ id, nameEn, nameBm, sortOrder }));
  }

  async listItems(): Promise<Item[]> {
    const rows = await this.prisma.item.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }] });
    return rows.map(toItem);
  }

  async setItemAvailable(itemId: string, available: boolean): Promise<void> {
    const { count } = await this.prisma.item.updateMany({ where: { id: itemId }, data: { available } });
    if (count !== 1) throw new StoreError("NOT_FOUND", `item ${itemId}`);
  }

  async listTables(): Promise<DiningTable[]> {
    const rows = await this.prisma.diningTable.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }] });
    return rows.map(toTable);
  }

  async getTableByToken(token: string): Promise<DiningTable | null> {
    const row = await this.prisma.diningTable.findUnique({ where: { qrToken: token } });
    return row ? toTable(row) : null;
  }

  async openSession(tableId: string): Promise<TableSession> {
    return this.prisma.$transaction(async (tx) => {
      const table = await tx.diningTable.findUnique({ where: { id: tableId }, select: { id: true } });
      if (!table) throw new StoreError("NOT_FOUND", `table ${tableId}`);
      const existing = await tx.tableSession.findFirst({
        where: { tableId, closedAt: null },
        orderBy: { openedAt: "asc" },
      });
      if (existing) return toSession(existing);
      const created = await tx.tableSession.create({
        data: { id: randomId("sess"), tableId, openedAt: this.now(), closedAt: null },
      });
      return toSession(created);
    });
  }

  async joinSession(sessionId: string, displayName: string): Promise<Participant> {
    const name = normalizeDisplayName(displayName);
    if (name === null) throw new StoreError("BAD_REQUEST", "displayName must be 1-40 characters");
    const participant = await this.prisma.$transaction(async (tx) => {
      await this.requireOpenSession(tx, sessionId);
      const row = await tx.participant.create({
        data: { id: randomId("part"), sessionId, displayName: name, joinedAt: this.now() },
      });
      return toParticipant(row);
    });
    this.publish({ type: "cart.changed", sessionId });
    return participant;
  }

  async getSession(sessionId: string): Promise<SessionView> {
    const row = await this.prisma.tableSession.findUnique({
      where: { id: sessionId },
      include: {
        participants: { orderBy: [{ joinedAt: "asc" }, { id: "asc" }] },
        cartLines: { orderBy: [{ addedAt: "asc" }, { participantId: "asc" }, { itemId: "asc" }] },
      },
    });
    if (!row) throw new StoreError("NOT_FOUND", `session ${sessionId}`);
    const { participants, cartLines, ...session } = row;
    return {
      session: toSession(session),
      participants: participants.map(toParticipant),
      lines: cartLines.map(toCartLine),
    };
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
    await this.prisma.$transaction(async (tx) => {
      await this.requireOpenSession(tx, sessionId);
      const participant = await tx.participant.findFirst({ where: { id: participantId, sessionId } });
      if (!participant) throw new StoreError("NOT_FOUND", `participant ${participantId}`);
      const item = await tx.item.findUnique({ where: { id: itemId }, select: { id: true, available: true } });
      if (!item) throw new StoreError("NOT_FOUND", `item ${itemId}`);

      const key = { participantId_itemId: { participantId, itemId } };
      if (qty === 0) {
        await tx.cartLine.deleteMany({ where: { participantId, itemId } });
        return;
      }
      if (!item.available) throw new StoreError("ITEM_UNAVAILABLE", `item ${itemId}`);
      await tx.cartLine.upsert({
        where: key,
        create: { sessionId, participantId, itemId, qty, remarks: remarks ?? "", addedAt: this.now() },
        update: remarks === undefined ? { qty } : { qty, remarks },
      });
    });
    this.publish({ type: "cart.changed", sessionId });
  }

  async findPromo(code: string): Promise<Promotion | null> {
    const promo = await this.promoByCode(this.prisma, code);
    return promo ? toPromotion(promo) : null;
  }

  async createOrder(sessionId: string, promoCode?: string): Promise<Order> {
    const order = await this.prisma.$transaction(async (tx) => {
      const session = await this.requireOpenSession(tx, sessionId);
      const lines = await tx.cartLine.findMany({
        where: { sessionId },
        orderBy: [{ addedAt: "asc" }, { participantId: "asc" }, { itemId: "asc" }],
        include: { item: { select: { priceSen: true, available: true } } },
      });
      if (lines.length === 0) throw new StoreError("EMPTY_CART");
      const soldOut = lines.find((l) => !l.item.available);
      if (soldOut) throw new StoreError("ITEM_UNAVAILABLE", `item ${soldOut.itemId}`);

      const now = this.now();
      let promo: Promotion | null = null;
      if (promoCode !== undefined && promoCode.trim() !== "") {
        const row = await this.promoByCode(tx, promoCode);
        promo = row ? toPromotion(row) : null;
        if (!isPromoUsable(promo, now)) throw new StoreError("PROMO_INVALID", promoCode);
      }

      // Prices are captured now; later menu price changes do not touch this order.
      const items = lines.map((l) => ({
        itemId: l.itemId,
        participantId: l.participantId,
        qty: l.qty,
        unitPriceSen: l.item.priceSen,
        remarks: l.remarks,
      }));

      const counter = await tx.orderSeq.update({ where: { id: 1 }, data: { next: { increment: 1 } } });
      const seq = counter.next - 1;
      const id = formatOrderId(seq);

      const row = await tx.order.create({
        data: {
          id,
          seq,
          tableId: session.tableId,
          sessionId,
          status: "PendingPayment",
          promoId: promo?.id ?? null,
          ...calcTotals(items, promo?.percent ?? null),
          createdAt: now,
          items: { create: items.map((i, position) => ({ ...i, position })) },
        },
        include: orderInclude,
      });
      await tx.cartLine.deleteMany({ where: { sessionId } });
      return toOrder(row);
    });
    return this.publishOrder(order);
  }

  async markOrderPaid(orderId: string): Promise<Order> {
    const order = await this.prisma.$transaction(async (tx) => {
      const order = await this.requireOrder(tx, orderId);
      if (order.status !== "PendingPayment") throw new StoreError("BAD_TRANSITION", `${order.status} -> paid`);
      await this.requireSharesPaid(tx, orderId);
      return this.applyTransition(tx, order, "New");
    });
    return this.publishOrder(order);
  }

  async updateOrderStatus(orderId: string, to: OrderStatus): Promise<Order> {
    const order = await this.prisma.$transaction(async (tx) => {
      const order = await this.requireOrder(tx, orderId);
      return this.applyTransition(tx, order, to);
    });
    return this.publishOrder(order);
  }

  async getOrder(orderId: string): Promise<Order | null> {
    const row = await this.prisma.order.findUnique({ where: { id: orderId }, include: orderInclude });
    return row ? toOrder(row) : null;
  }

  async listOrders(filter: OrderFilter = {}): Promise<Order[]> {
    const { statuses, since, sessionId } = filter;
    const where: Prisma.OrderWhereInput = {};
    if (statuses) where.status = { in: statuses };
    if (sessionId !== undefined) where.sessionId = sessionId;
    if (since !== undefined) {
      const sinceDate = new Date(since);
      // Same as BrowserStore: an unparseable `since` matches nothing.
      if (Number.isNaN(sinceDate.getTime())) return [];
      where.createdAt = { gte: sinceDate };
    }
    // Items are loaded with a join on the same filter instead of `include`: with a month of history,
    // `include` would bind one parameter per order and pass SQLite's bound-parameter limit.
    const [rows, items] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, orderBy: [{ createdAt: "desc" }, { seq: "desc" }] }),
      this.prisma.orderItem.findMany({ where: { order: where }, orderBy: [{ orderId: "asc" }, { position: "asc" }] }),
    ]);
    const byOrder = new Map<string, OrderRow["items"]>();
    for (const i of items) {
      const list = byOrder.get(i.orderId);
      if (list) list.push(i);
      else byOrder.set(i.orderId, [i]);
    }
    return rows.map((r) => toOrder({ ...r, items: byOrder.get(r.id) ?? [] }));
  }

  async setBillShares(orderId: string, method: SplitMethod, payerId?: string): Promise<BillShare[]> {
    const { shares, sessionId, settled } = await this.prisma.$transaction(async (tx) => {
      const row = await tx.order.findUnique({ where: { id: orderId }, include: orderInclude });
      if (!row) throw new StoreError("NOT_FOUND", `order ${orderId}`);
      if (row.status !== "PendingPayment") throw new StoreError("BAD_TRANSITION", `${row.status} -> split`);
      // Locked once someone paid a share (a 0-sen share, paid by nobody, does not count), or once a
      // share has a ToyyibPay bill (a payment in progress: replacing the share would leave that bill
      // paying for a share that no longer exists).
      const locked = await tx.billShare.count({
        where: { orderId, OR: [{ paidAt: { not: null }, amountSen: { gt: 0 } }, { billCode: { not: null } }] },
      });
      if (locked > 0) throw new StoreError("SPLIT_LOCKED", `order ${orderId}`);
      const sessionId = row.sessionId;
      if (sessionId === null) throw new StoreError("BAD_REQUEST", `order ${orderId} has no session`);
      const participants = await tx.participant.findMany({
        where: { sessionId },
        orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
      });
      const amounts = splitOrThrow(() => splitBill(toOrder(row), method, participants.map(toParticipant), payerId));

      // Deletes only what the check above let through, so even a share paid or billed since then
      // is never lost.
      await tx.billShare.deleteMany({
        where: { orderId, billCode: null, OR: [{ paidAt: null }, { amountSen: 0 }] },
      });
      if ((await tx.billShare.count({ where: { orderId } })) > 0) throw new StoreError("SPLIT_LOCKED", `order ${orderId}`);
      const at = this.now();
      const data = amounts.map((a, position) => ({
        id: randomId("share"),
        orderId,
        participantId: a.participantId,
        position,
        amountSen: a.amountSen,
        method,
        // Nothing to pay: a 0-sen share is paid as soon as it exists.
        paidAt: a.amountSen === 0 ? at : null,
      }));
      await tx.billShare.createMany({ data });
      // Every share was 0 sen (a free order): it goes to the kitchen like any paid order.
      const settled = data.every((d) => d.paidAt !== null) ? await this.applyTransition(tx, row, "New") : null;
      const rows = await tx.billShare.findMany({ where: { orderId }, orderBy: [...shareOrder] });
      return { shares: rows.map(toBillShare), sessionId, settled };
    });
    this.publish({ type: "bill.changed", orderId, sessionId });
    if (settled) this.publishOrder(settled);
    return shares;
  }

  async listBillShares(orderId: string): Promise<BillShare[]> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { billShares: { orderBy: [...shareOrder] } },
    });
    if (!row) throw new StoreError("NOT_FOUND", `order ${orderId}`);
    return row.billShares.map(toBillShare);
  }

  async payBillShare(shareId: string): Promise<{ share: BillShare; order: Order }> {
    const result = await this.prisma.$transaction(async (tx) => {
      const found = await tx.billShare.findUnique({ where: { id: shareId }, select: { orderId: true } });
      if (!found) throw new StoreError("NOT_FOUND", `share ${shareId}`);
      const order = await this.requireOrder(tx, found.orderId);
      if (order.status !== "PendingPayment") throw new StoreError("BAD_TRANSITION", `${order.status} -> paid`);
      // Guarded on paidAt, so a double tap or a repeated callback pays the share once.
      const { count } = await tx.billShare.updateMany({ where: { id: shareId, paidAt: null }, data: { paidAt: this.now() } });
      if (count !== 1) throw new StoreError("BAD_TRANSITION", `share ${shareId} already paid`);

      const unpaid = await tx.billShare.count({ where: { orderId: order.id, paidAt: null } });
      const settled = unpaid === 0;
      const updated = settled
        ? await this.applyTransition(tx, order, "New")
        : toOrder(await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude }));
      const share = toBillShare(await tx.billShare.findUniqueOrThrow({ where: { id: shareId } }));
      return { share, order: updated, settled };
    });
    const { share, order, settled } = result;
    // sessionId is never null here: setBillShares refuses orders without a session.
    this.publish({ type: "bill.changed", orderId: order.id, sessionId: order.sessionId ?? "" });
    if (settled) this.publishOrder(order);
    return { share, order };
  }

  // -------------------------------------------------------------------------
  // PaymentRefStore (server-only; not part of DataStore)

  async getBillShare(shareId: string): Promise<(BillShare & { billCode: string | null }) | null> {
    const row = await this.prisma.billShare.findUnique({ where: { id: shareId } });
    return row ? { ...toBillShare(row), billCode: row.billCode } : null;
  }

  async setShareBillCode(shareId: string, billCode: string): Promise<string> {
    // Only a share with no bill yet takes the code, so two concurrent Pay taps keep the first bill.
    const { count } = await this.prisma.billShare.updateMany({
      where: { id: shareId, billCode: null },
      data: { billCode },
    });
    if (count === 1) return billCode;
    const row = await this.prisma.billShare.findUnique({ where: { id: shareId }, select: { billCode: true } });
    if (!row?.billCode) throw new StoreError("NOT_FOUND", `share ${shareId}`);
    return row.billCode;
  }

  async findShareByBillCode(billCode: string): Promise<BillShare | null> {
    const row = await this.prisma.billShare.findUnique({ where: { billCode } });
    return row ? toBillShare(row) : null;
  }

  // -------------------------------------------------------------------------
  // Helpers

  private async requireSession(tx: Tx, sessionId: string): Promise<SessionRow> {
    const session = await tx.tableSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new StoreError("NOT_FOUND", `session ${sessionId}`);
    return session;
  }

  /** A session that can still be written to. */
  private async requireOpenSession(tx: Tx, sessionId: string): Promise<SessionRow> {
    const session = await this.requireSession(tx, sessionId);
    if (session.closedAt !== null) throw new StoreError("SESSION_CLOSED", `session ${sessionId}`);
    return session;
  }

  private async requireOrder(tx: Tx, orderId: string) {
    const order = await tx.order.findUnique({ where: { id: orderId } });
    if (!order) throw new StoreError("NOT_FOUND", `order ${orderId}`);
    return order;
  }

  /** Pay before cooking: an order with shares reaches New only once every share is paid. */
  private async requireSharesPaid(tx: Tx, orderId: string): Promise<void> {
    const unpaid = await tx.billShare.count({ where: { orderId, paidAt: null } });
    if (unpaid > 0) throw new StoreError("SHARES_UNPAID", `order ${orderId}`);
  }

  private async promoByCode(db: Tx | PrismaClient, code: string): Promise<PromotionRow | null> {
    // Few promos, and SQLite has no case-insensitive mode in Prisma: compare normalised codes here,
    // exactly as BrowserStore does.
    const wanted = normalizePromoCode(code);
    const all = await db.promotion.findMany({ orderBy: { id: "asc" } });
    return all.find((p) => normalizePromoCode(p.code) === wanted) ?? null;
  }

  /** Validates and applies a status change, with its timestamp and table/session side effects. */
  private async applyTransition(
    tx: Tx,
    order: { id: string; status: OrderStatus; tableId: string; sessionId: string | null },
    to: OrderStatus,
  ): Promise<Order> {
    if (!canTransition(order.status, to)) throw new StoreError("BAD_TRANSITION", `${order.status} -> ${to}`);
    if (to === "New") await this.requireSharesPaid(tx, order.id);
    const at = this.now();
    const stamp: Prisma.OrderUpdateManyMutationInput =
      to === "New"
        ? { paidAt: at }
        : to === "Cooking"
          ? { cookingAt: at }
          : to === "Ready"
            ? { readyAt: at }
            : to === "Served"
              ? { servedAt: at }
              : { cancelledAt: at };
    // Guarded on the status we read, so a concurrent change can never be applied twice.
    const { count } = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: to, ...stamp },
    });
    if (count !== 1) throw new StoreError("BAD_TRANSITION", `${order.status} -> ${to}`);

    if (to === "New") {
      await tx.diningTable.updateMany({ where: { id: order.tableId }, data: { status: "Occupied" } });
    } else if (to === "Served" || to === "Cancelled") {
      // Free the table and close the session only when this was the table's last active order.
      const busy = await tx.order.count({
        where: { tableId: order.tableId, id: { not: order.id }, status: { in: [...ACTIVE_ORDER_STATUSES] } },
      });
      if (busy === 0) {
        await tx.diningTable.updateMany({ where: { id: order.tableId }, data: { status: "Available" } });
        if (order.sessionId) {
          await tx.tableSession.updateMany({ where: { id: order.sessionId, closedAt: null }, data: { closedAt: at } });
        }
      }
    }
    const row = await tx.order.findUniqueOrThrow({ where: { id: order.id }, include: orderInclude });
    return toOrder(row);
  }

  // Admin methods land in PrismaStore in plan 4 task 3; the contract skips them until then.
  async createCategory(): Promise<Category> {
    throw new Error("plan 4 task 3");
  }

  async updateCategory(): Promise<Category> {
    throw new Error("plan 4 task 3");
  }

  async deleteCategory(): Promise<void> {
    throw new Error("plan 4 task 3");
  }

  async createItem(): Promise<Item> {
    throw new Error("plan 4 task 3");
  }

  async updateItem(): Promise<Item> {
    throw new Error("plan 4 task 3");
  }

  async deleteItem(): Promise<{ archived: boolean }> {
    throw new Error("plan 4 task 3");
  }

  async createTable(): Promise<DiningTable> {
    throw new Error("plan 4 task 3");
  }

  async updateTable(): Promise<DiningTable> {
    throw new Error("plan 4 task 3");
  }

  async deleteTable(): Promise<{ archived: boolean }> {
    throw new Error("plan 4 task 3");
  }

  async regenerateTableToken(): Promise<DiningTable> {
    throw new Error("plan 4 task 3");
  }

  async listPromotions(): Promise<Promotion[]> {
    throw new Error("plan 4 task 3");
  }

  async createPromotion(): Promise<Promotion> {
    throw new Error("plan 4 task 3");
  }

  async updatePromotion(): Promise<Promotion> {
    throw new Error("plan 4 task 3");
  }

  async deletePromotion(): Promise<void> {
    throw new Error("plan 4 task 3");
  }

  async listEmployees(): Promise<Employee[]> {
    throw new Error("plan 4 task 3");
  }

  async createEmployee(): Promise<Employee> {
    throw new Error("plan 4 task 3");
  }

  async updateEmployee(): Promise<Employee> {
    throw new Error("plan 4 task 3");
  }

  async deleteEmployee(): Promise<void> {
    throw new Error("plan 4 task 3");
  }

  async pageOrders(): Promise<OrderPage> {
    throw new Error("plan 4 task 3");
  }
}
