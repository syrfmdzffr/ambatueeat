// Real-mode DataStore over Prisma + SQLite. Behaves exactly like BrowserStore
// (the shared contract in store.contract.ts runs against both). Server-only.
import {
  checkCategory,
  checkEmployee,
  checkItem,
  checkPromotion,
  checkTable,
  itemInputOf,
  type CategoryInput,
  type EmployeeInput,
  type ItemInput,
  type PromotionInput,
  type TableInput,
} from "@/domain/admin-input";
import {
  computeInsights,
  insightWindows,
  kitchenStats,
  pairRules,
  publicPairs,
  rangeKey,
  type Insights,
  type InsightsRange,
  type KitchenStats,
  type PairRule,
  type PublicPair,
  type TimeWindow,
} from "@/domain/insights";
import { isValidQty, isValidRemarks, normalizeDisplayName } from "@/domain/limits";
import { mytDayStart, mytYmd, mytYmdStart } from "@/domain/myt";
import { ACTIVE_ORDER_STATUSES, canTransition, formatOrderId } from "@/domain/order-status";
import { calcTotals } from "@/domain/pricing";
import { isPromoUsable, normalizePromoCode } from "@/domain/promo";
import { newQrToken } from "@/domain/qr";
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
import { randomInt } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { publishSafely, type AppEvent, type CatalogKind, type EventBus } from "@/realtime/events";
import { serverBus } from "@/realtime/server-bus";
import { buildSeed } from "./seed";
import type { AiUsageStore, PaymentRefStore, SessionLookupStore, StaffAuthStore, StaffCredentials } from "./server-store";
import {
  StoreError,
  checkPage,
  checkedOrThrow,
  sameTableName,
  slugId,
  sortEmployees,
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
type EmployeeRow = Prisma.EmployeeGetPayload<object>;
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
    archived: r.archived,
  };
}

const toTable = (r: TableRow): DiningTable => ({
  id: r.id,
  name: r.name,
  qrToken: r.qrToken,
  status: r.status,
  archived: r.archived,
});

/** Drops the password hash and session epoch: they never leave the server-only auth calls. */
const toEmployee = (r: EmployeeRow): Employee => ({
  id: r.id,
  name: r.name,
  role: r.role,
  type: r.type,
  hourlyRateSen: r.hourlyRateSen,
});

const categorySelect = { id: true, nameEn: true, nameBm: true, sortOrder: true } as const;

const promotionData = (value: PromotionInput) => ({
  ...value,
  validFrom: new Date(value.validFrom),
  validTo: new Date(value.validTo),
});

async function idsOf(rows: Promise<{ id: string }[]>): Promise<Set<string>> {
  return new Set((await rows).map((r) => r.id));
}

/** An ItemInput as Item columns (allergens are a JSON string in SQLite). */
const itemData = (value: ItemInput) => ({ ...value, allergens: JSON.stringify(value.allergens) });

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

/** Newest first; seq breaks ties, so A-1000 sorts after A-999. */
const newestFirst = [{ createdAt: "desc" }, { seq: "desc" }] satisfies Prisma.OrderOrderByWithRelationInput[];

/** The filter as a where clause; null when it can match nothing (an unparseable since or until, as in BrowserStore). */
function orderWhere(filter: OrderFilter): Prisma.OrderWhereInput | null {
  const { statuses, since, until, sessionId } = filter;
  const where: Prisma.OrderWhereInput = {};
  if (statuses) where.status = { in: statuses };
  if (sessionId !== undefined) where.sessionId = sessionId;
  const createdAt: Prisma.DateTimeFilter = {};
  if (since !== undefined) {
    const sinceDate = new Date(since);
    if (Number.isNaN(sinceDate.getTime())) return null;
    createdAt.gte = sinceDate;
  }
  if (until !== undefined) {
    const untilDate = new Date(until);
    if (Number.isNaN(untilDate.getTime())) return null;
    createdAt.lt = untilDate;
  }
  if (since !== undefined || until !== undefined) where.createdAt = createdAt;
  return where;
}

function randomId(prefix: string): string {
  return `${prefix}-${globalThis.crypto.randomUUID()}`;
}

// ---------------------------------------------------------------------------
// Seeding

/**
 * Replaces everything in the database with buildSeed(now). Used by `npm run seed`
 * and by the tests. Runs in one transaction. Every seeded employee gets `staffPasswordHash`
 * (default null: no one can sign in) and session epoch 0.
 */
export async function seedDatabase(
  prisma: PrismaClient,
  now: Date,
  opts: { staffPasswordHash?: string | null } = {},
): Promise<void> {
  const passwordHash = opts.staffPasswordHash ?? null;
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
        data: seed.items.map((i, position) => ({
          ...itemData(itemInputOf(i)),
          id: i.id,
          position,
          archived: i.archived,
        })),
      });
      await tx.diningTable.createMany({
        data: seed.tables.map((t, position) => ({
          id: t.id,
          name: t.name,
          qrToken: t.qrToken,
          status: t.status,
          archived: t.archived,
          position,
        })),
      });
      await tx.promotion.createMany({
        data: seed.promotions.map((p) => ({ ...p, validFrom: new Date(p.validFrom), validTo: new Date(p.validTo) })),
      });
      await tx.employee.createMany({
        data: seed.employees.map((e) => ({ ...e, passwordHash, sessionEpoch: 0 })),
      });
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

/** How many fresh tokens createTable / regenerateTableToken try before giving up on clashes. */
const TOKEN_ATTEMPTS = 5;

/** How long getInsights answers from memory (any order write in this process clears it sooner). */
const INSIGHTS_MEMO_MS = 10_000;
/** At most this many ranges are memoised: custom ranges are many, and each answer is a few KB. */
export const INSIGHTS_MEMO_MAX = 16;
/** How long getPairings reuses its 30-day pair rules (archived dishes are still left out at once). */
const PAIRS_MEMO_MS = 10 * 60_000;
const DAY_MS = 86_400_000;

/** Orders that count as a sale (isCountedOrder), as a where clause. */
const countedWhere = {
  paidAt: { not: null },
  status: { notIn: ["PendingPayment", "Cancelled"] },
} satisfies Prisma.OrderWhereInput;

/** The Order fields, and nothing else (no seq, no line ids or positions). */
const orderSelect = {
  id: true,
  tableId: true,
  sessionId: true,
  status: true,
  promoId: true,
  subtotalSen: true,
  serviceSen: true,
  discountSen: true,
  totalSen: true,
  createdAt: true,
  paidAt: true,
  cookingAt: true,
  readyAt: true,
  servedAt: true,
  cancelledAt: true,
} as const;
const lineSelect = {
  orderId: true,
  itemId: true,
  participantId: true,
  qty: true,
  unitPriceSen: true,
  remarks: true,
} as const;

export class PrismaStore implements DataStore, PaymentRefStore, StaffAuthStore, AiUsageStore, SessionLookupStore {
  private readonly now: () => Date;
  private readonly bus: EventBus;
  /** Bumped by every order or menu write in this process; a memo from an earlier epoch is stale. */
  private writeEpoch = 0;
  private readonly insightsMemo = new Map<string, { epoch: number; expires: number; value: Insights }>();
  private pairsMemo: { expires: number; rules: PairRule[] } | null = null;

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

  private publishCatalog(kind: CatalogKind): void {
    this.changed();
    this.publish({ type: "catalog.changed", kind });
  }

  private publishOrder(order: Order): Order {
    this.changed();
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
    await this.prisma.$transaction(async (tx) => {
      const item = await this.requireItem(tx, itemId);
      if (item.archived) throw new StoreError("BAD_REQUEST", `item ${itemId} is archived`);
      await tx.item.update({ where: { id: itemId }, data: { available } });
    });
    this.publishCatalog("menu");
  }

  async listTables(): Promise<DiningTable[]> {
    const rows = await this.prisma.diningTable.findMany({ orderBy: [{ position: "asc" }, { id: "asc" }] });
    return rows.map(toTable);
  }

  async getTableByToken(token: string): Promise<DiningTable | null> {
    const row = await this.prisma.diningTable.findUnique({ where: { qrToken: token } });
    return row && !row.archived ? toTable(row) : null;
  }

  async sessionTableId(sessionId: string): Promise<string | null> {
    const row = await this.prisma.tableSession.findUnique({ where: { id: sessionId }, select: { tableId: true } });
    return row?.tableId ?? null;
  }

  async openSession(tableId: string): Promise<TableSession> {
    return this.prisma.$transaction(async (tx) => {
      await this.requireLiveTable(tx, tableId);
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
    const where = orderWhere(filter);
    if (where === null) return [];
    // Items are loaded with a join on the same filter instead of `include`: with a month of history,
    // `include` would bind one parameter per order and pass SQLite's bound-parameter limit.
    const [rows, items] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, orderBy: newestFirst }),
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
    this.changed();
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
    this.changed();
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

  // -------------------------------------------------------------------------
  // Insights: computed here, so the browser only ever receives the aggregate.

  /** Drops the insights memo: called after every committed order or menu write. */
  private changed(): void {
    this.writeEpoch++;
    this.insightsMemo.clear();
  }

  /**
   * Counted orders created in [since, until), with their lines: the Order fields only. Lines are
   * loaded with a join on the same filter (see listOrders) to stay inside SQLite's parameter limit.
   */
  private async countedOrders(where: Prisma.OrderWhereInput): Promise<Order[]> {
    const counted = { AND: [countedWhere, where] };
    const [rows, lines] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where: counted, select: orderSelect, orderBy: newestFirst }),
      this.prisma.orderItem.findMany({
        where: { order: counted },
        select: lineSelect,
        orderBy: [{ orderId: "asc" }, { position: "asc" }],
      }),
    ]);
    const byOrder = new Map<string, (typeof lines)[number][]>();
    for (const l of lines) {
      const list = byOrder.get(l.orderId);
      if (list) list.push(l);
      else byOrder.set(l.orderId, [l]);
    }
    return rows.map((r) => ({
      ...r,
      createdAt: iso(r.createdAt),
      paidAt: isoOrNull(r.paidAt),
      cookingAt: isoOrNull(r.cookingAt),
      readyAt: isoOrNull(r.readyAt),
      servedAt: isoOrNull(r.servedAt),
      cancelledAt: isoOrNull(r.cancelledAt),
      items: (byOrder.get(r.id) ?? []).map((l) => ({
        itemId: l.itemId,
        participantId: l.participantId,
        qty: l.qty,
        unitPriceSen: l.unitPriceSen,
        remarks: l.remarks,
      })),
    }));
  }

  private createdIn(w: TimeWindow): Prisma.OrderWhereInput {
    return { createdAt: { gte: new Date(w.since), lt: new Date(w.until) } };
  }

  /** Memoised for 10 s by range; any order or menu write in this process clears the memo. */
  async getInsights(range: InsightsRange): Promise<Insights> {
    const now = this.now();
    const w = insightWindows(range, now);
    if (w === null) throw new StoreError("BAD_REQUEST", "invalid insights range");
    const key = rangeKey(range);
    const hit = this.insightsMemo.get(key);
    if (hit && hit.epoch === this.writeEpoch && hit.expires > now.getTime()) return structuredClone(hit.value);

    const epoch = this.writeEpoch;
    const since = Math.min(w.previous.since, w.heatmap.since, w.current.since);
    const until = Math.max(w.previous.until, w.heatmap.until, w.current.until);
    const [orders, items] = await Promise.all([
      this.countedOrders(this.createdIn({ since, until })),
      this.listItems(),
    ]);
    const value = computeInsights(orders, items, range, now)!;
    // A write that landed while we read leaves the result unmemoised.
    if (epoch === this.writeEpoch) {
      // Drop expired entries, then the oldest while full, so the memo never grows without bound.
      for (const [k, v] of this.insightsMemo) if (v.expires <= now.getTime()) this.insightsMemo.delete(k);
      this.insightsMemo.delete(key);
      while (this.insightsMemo.size >= INSIGHTS_MEMO_MAX) {
        this.insightsMemo.delete(this.insightsMemo.keys().next().value!);
      }
      this.insightsMemo.set(key, { epoch, expires: now.getTime() + INSIGHTS_MEMO_MS, value });
    }
    return structuredClone(value);
  }

  /**
   * The 30-day pair rules are reused for 10 minutes (staleness is fine for suggestions); the menu
   * is read on every call, so an archived dish drops out at once.
   */
  async getPairings(): Promise<PublicPair[]> {
    const now = this.now();
    const memo = this.pairsMemo && this.pairsMemo.expires > now.getTime() ? this.pairsMemo.rules : null;
    const w = insightWindows({ preset: "30d" }, now)!.current;
    const [rules, items] = await Promise.all([
      memo ?? this.countedOrders(this.createdIn(w)).then((orders) => pairRules(orders, w)),
      this.listItems(),
    ]);
    if (memo === null) this.pairsMemo = { expires: now.getTime() + PAIRS_MEMO_MS, rules };
    return publicPairs(rules, items);
  }

  async getKitchenStats(): Promise<KitchenStats> {
    const now = this.now();
    const start = mytDayStart(now.getTime());
    const orders = await this.countedOrders({
      readyAt: { gte: new Date(start), lt: new Date(start + DAY_MS) },
    });
    return kitchenStats(orders, now);
  }

  async pageOrders(filter: OrderFilter, page: { offset: number; limit: number }): Promise<OrderPage> {
    checkPage(page);
    const where = orderWhere(filter);
    if (where === null) return { orders: [], total: 0 };
    // One read, so the page and the total agree. At most 100 orders, so `include` stays well
    // inside SQLite's bound-parameter limit.
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        orderBy: newestFirst,
        skip: page.offset,
        take: page.limit,
        include: orderInclude,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { orders: rows.map(toOrder), total };
  }

  // -------------------------------------------------------------------------
  // Admin: categories

  async createCategory(input: CategoryInput): Promise<Category> {
    const value = checkedOrThrow(checkCategory(input));
    const category = await this.prisma.$transaction(async (tx) => {
      const taken = await idsOf(tx.category.findMany({ select: { id: true } }));
      const id = slugId("cat", value.nameEn, (x) => taken.has(x));
      return tx.category.create({ data: { id, ...value }, select: categorySelect });
    });
    this.publishCatalog("menu");
    return category;
  }

  async updateCategory(id: string, input: CategoryInput): Promise<Category> {
    const value = checkedOrThrow(checkCategory(input));
    const category = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.category.updateMany({ where: { id }, data: value });
      if (count !== 1) throw new StoreError("NOT_FOUND", `category ${id}`);
      return tx.category.findUniqueOrThrow({ where: { id }, select: categorySelect });
    });
    this.publishCatalog("menu");
    return category;
  }

  async deleteCategory(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.category.findUnique({ where: { id }, select: { id: true } });
      if (!found) throw new StoreError("NOT_FOUND", `category ${id}`);
      // Archived items count: they still belong to the category.
      if ((await tx.item.count({ where: { categoryId: id } })) > 0)
        throw new StoreError("IN_USE", "Move or delete the items in this category first");
      await tx.category.delete({ where: { id } });
    });
    this.publishCatalog("menu");
  }

  // -------------------------------------------------------------------------
  // Admin: items

  async createItem(input: ItemInput): Promise<Item> {
    const value = checkedOrThrow(checkItem(input));
    const item = await this.prisma.$transaction(async (tx) => {
      await this.requireCategory(tx, value.categoryId);
      const taken = await idsOf(tx.item.findMany({ select: { id: true } }));
      const id = slugId("item", value.nameEn, (x) => taken.has(x));
      const last = await tx.item.aggregate({ _max: { position: true } });
      const row = await tx.item.create({
        data: { ...itemData(value), id, position: (last._max.position ?? -1) + 1, archived: false },
      });
      return toItem(row);
    });
    this.publishCatalog("menu");
    return item;
  }

  async updateItem(id: string, input: ItemInput): Promise<Item> {
    const value = checkedOrThrow(checkItem(input));
    const item = await this.prisma.$transaction(async (tx) => {
      const item = await this.requireItem(tx, id);
      if (item.archived) throw new StoreError("BAD_REQUEST", `item ${id} is archived`);
      await this.requireCategory(tx, value.categoryId);
      return toItem(await tx.item.update({ where: { id }, data: itemData(value) }));
    });
    this.publishCatalog("menu");
    return item;
  }

  async deleteItem(id: string): Promise<{ archived: boolean }> {
    const { archived, sessions } = await this.prisma.$transaction(async (tx) => {
      await this.requireItem(tx, id);
      if ((await tx.orderItem.count({ where: { itemId: id } })) > 0) {
        await tx.item.update({ where: { id }, data: { archived: true, available: false } });
        return { archived: true, sessions: [] as string[] };
      }
      const lines = await tx.cartLine.findMany({ where: { itemId: id }, select: { sessionId: true } });
      await tx.cartLine.deleteMany({ where: { itemId: id } });
      await tx.item.delete({ where: { id } });
      return { archived: false, sessions: [...new Set(lines.map((l) => l.sessionId))] };
    });
    this.publishCatalog("menu");
    for (const sessionId of sessions) this.publish({ type: "cart.changed", sessionId });
    return { archived };
  }

  // -------------------------------------------------------------------------
  // Admin: tables

  async createTable(input: TableInput): Promise<DiningTable> {
    const value = checkedOrThrow(checkTable(input));
    const table = await this.prisma.$transaction(async (tx) => {
      await this.requireUniqueTableName(tx, value.name);
      let id: string;
      do id = `table-${newQrToken()}`;
      while (await tx.diningTable.findUnique({ where: { id }, select: { id: true } }));
      const last = await tx.diningTable.aggregate({ _max: { position: true } });
      const row = await tx.diningTable.create({
        data: {
          id,
          name: value.name,
          qrToken: await this.freshToken(tx),
          status: "Available",
          archived: false,
          position: (last._max.position ?? -1) + 1,
        },
      });
      return toTable(row);
    });
    this.publishCatalog("tables");
    return table;
  }

  async updateTable(id: string, input: TableInput): Promise<DiningTable> {
    const value = checkedOrThrow(checkTable(input));
    const table = await this.prisma.$transaction(async (tx) => {
      await this.requireLiveTable(tx, id);
      await this.requireUniqueTableName(tx, value.name, id);
      return toTable(await tx.diningTable.update({ where: { id }, data: { name: value.name } }));
    });
    this.publishCatalog("tables");
    return table;
  }

  async deleteTable(id: string): Promise<{ archived: boolean }> {
    const archived = await this.prisma.$transaction(async (tx) => {
      const table = await this.requireLiveTable(tx, id);
      await this.requireIdle(tx, table);
      const orders = await tx.order.count({ where: { tableId: id } });
      const sessions = await tx.tableSession.count({ where: { tableId: id } });
      if (orders > 0 || sessions > 0) {
        // The token is kept (it is unique), but getTableByToken no longer resolves it.
        await tx.diningTable.update({ where: { id }, data: { archived: true } });
        return true;
      }
      await tx.diningTable.delete({ where: { id } });
      return false;
    });
    this.publishCatalog("tables");
    return { archived };
  }

  async regenerateTableToken(id: string): Promise<DiningTable> {
    const table = await this.prisma.$transaction(async (tx) => {
      const table = await this.requireLiveTable(tx, id);
      await this.requireIdle(tx, table);
      const qrToken = await this.freshToken(tx);
      return toTable(await tx.diningTable.update({ where: { id }, data: { qrToken } }));
    });
    this.publishCatalog("tables");
    return table;
  }

  // -------------------------------------------------------------------------
  // Admin: promotions

  async listPromotions(): Promise<Promotion[]> {
    const rows = await this.prisma.promotion.findMany({ orderBy: [{ code: "asc" }, { id: "asc" }] });
    return rows.map(toPromotion);
  }

  async createPromotion(input: PromotionInput): Promise<Promotion> {
    const value = checkedOrThrow(checkPromotion(input));
    const promo = await this.prisma.$transaction(async (tx) => {
      await this.requireUniqueCode(tx, value.code);
      const taken = await idsOf(tx.promotion.findMany({ select: { id: true } }));
      const id = slugId("promo", value.code, (x) => taken.has(x));
      return toPromotion(await tx.promotion.create({ data: { id, ...promotionData(value) } }));
    });
    this.publishCatalog("promotions");
    return promo;
  }

  async updatePromotion(id: string, input: PromotionInput): Promise<Promotion> {
    const value = checkedOrThrow(checkPromotion(input));
    const promo = await this.prisma.$transaction(async (tx) => {
      await this.requirePromotion(tx, id);
      await this.requireUniqueCode(tx, value.code, id);
      return toPromotion(await tx.promotion.update({ where: { id }, data: promotionData(value) }));
    });
    this.publishCatalog("promotions");
    return promo;
  }

  async deletePromotion(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.requirePromotion(tx, id);
      if ((await tx.order.count({ where: { promoId: id } })) > 0)
        throw new StoreError("IN_USE", "This promotion has been used; switch it off instead");
      await tx.promotion.delete({ where: { id } });
    });
    this.publishCatalog("promotions");
  }

  // -------------------------------------------------------------------------
  // Admin: staff

  async listEmployees(): Promise<Employee[]> {
    return sortEmployees((await this.prisma.employee.findMany()).map(toEmployee));
  }

  async createEmployee(input: EmployeeInput): Promise<Employee> {
    const value = checkedOrThrow(checkEmployee(input));
    const employee = await this.prisma.$transaction(async (tx) => {
      const taken = await idsOf(tx.employee.findMany({ select: { id: true } }));
      const id = slugId("emp", value.name, (x) => taken.has(x));
      // No password: the Owner sets one before the employee can sign in. IDs come from names, so a
      // new hire can get the ID of someone deleted earlier; a random starting epoch keeps the old
      // person's unexpired cookie from matching the new account.
      return toEmployee(
        await tx.employee.create({ data: { id, ...value, passwordHash: null, sessionEpoch: randomInt(1, 2 ** 30) } }),
      );
    });
    this.publishCatalog("staff");
    return employee;
  }

  async updateEmployee(id: string, input: EmployeeInput): Promise<Employee> {
    const value = checkedOrThrow(checkEmployee(input));
    const employee = await this.prisma.$transaction(async (tx) => {
      const employee = await this.requireEmployee(tx, id);
      if (value.role !== "Owner") await this.requireAnotherOwner(tx, employee);
      // Only the profile changes; the password and session epoch are left alone.
      return toEmployee(await tx.employee.update({ where: { id }, data: value }));
    });
    this.publishCatalog("staff");
    return employee;
  }

  async deleteEmployee(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.requireAnotherOwner(tx, await this.requireEmployee(tx, id));
      await tx.employee.delete({ where: { id } });
    });
    this.publishCatalog("staff");
  }

  // -------------------------------------------------------------------------
  // StaffAuthStore (server-only; not part of DataStore)

  async getStaffCredentials(employeeId: string): Promise<StaffCredentials | null> {
    const row = await this.prisma.employee.findUnique({ where: { id: employeeId } });
    return row ? { employee: toEmployee(row), passwordHash: row.passwordHash, sessionEpoch: row.sessionEpoch } : null;
  }

  async setStaffPasswordHash(employeeId: string, passwordHash: string): Promise<void> {
    const { count } = await this.prisma.employee.updateMany({
      where: { id: employeeId },
      data: { passwordHash, sessionEpoch: { increment: 1 } },
    });
    if (count !== 1) throw new StoreError("NOT_FOUND", `employee ${employeeId}`);
  }

  // -------------------------------------------------------------------------
  // AiUsageStore (server-only; not part of DataStore)

  async reserveAiCall(day: string, ipKey: string, perIp: number, globalCap: number): Promise<boolean> {
    const dayStart = mytYmdStart(day);
    if (dayStart === null) throw new StoreError("BAD_REQUEST", `bad day ${day}`);
    const ipRow = `ip:${ipKey}`;
    // Plain autocommit statements, each atomic in SQLite, so several instances (or connections) on
    // one database never hold a transaction open across awaits. Both rows exist first; then each
    // counter is bumped only while under its cap. The IP goes first: when the global cap refuses,
    // the IP's count is given back, so a refusal counts nothing and the global count never passes
    // its cap. A crash between the two leaves at most one extra IP count (fails closed).
    await this.prisma.$executeRaw`INSERT OR IGNORE INTO "AiUsage" ("day", "key", "count") VALUES (${day}, 'global', 0), (${day}, ${ipRow}, 0)`;
    const ipOk = await this.prisma.$executeRaw`UPDATE "AiUsage" SET "count" = "count" + 1 WHERE "day" = ${day} AND "key" = ${ipRow} AND "count" < ${perIp}`;
    let ok = false;
    if (ipOk === 1) {
      const globalOk = await this.prisma.$executeRaw`UPDATE "AiUsage" SET "count" = "count" + 1 WHERE "day" = ${day} AND "key" = 'global' AND "count" < ${globalCap}`;
      ok = globalOk === 1;
      if (!ok) {
        await this.prisma.$executeRaw`UPDATE "AiUsage" SET "count" = "count" - 1 WHERE "day" = ${day} AND "key" = ${ipRow} AND "count" > 0`;
      }
    }
    // Keep today and the two days before it (Malaysia days, so string order is date order).
    const cutoff = mytYmd(dayStart - 2 * DAY_MS);
    await this.prisma.aiUsage.deleteMany({ where: { day: { lt: cutoff } } });
    return ok;
  }

  // -------------------------------------------------------------------------
  // Admin helpers

  private async requireItem(tx: Tx, itemId: string): Promise<ItemRow> {
    const item = await tx.item.findUnique({ where: { id: itemId } });
    if (!item) throw new StoreError("NOT_FOUND", `item ${itemId}`);
    return item;
  }

  private async requireCategory(tx: Tx, categoryId: string): Promise<void> {
    const found = await tx.category.findUnique({ where: { id: categoryId }, select: { id: true } });
    if (!found) throw new StoreError("BAD_REQUEST", `unknown category ${categoryId}`);
  }

  /** A table that has not been archived. */
  private async requireLiveTable(tx: Tx, tableId: string): Promise<TableRow> {
    const table = await tx.diningTable.findUnique({ where: { id: tableId } });
    if (!table || table.archived) throw new StoreError("NOT_FOUND", `table ${tableId}`);
    return table;
  }

  private async requireUniqueTableName(tx: Tx, name: string, exceptId?: string): Promise<void> {
    // Few tables, and SQLite has no case-insensitive mode in Prisma: compare here, as BrowserStore does.
    const live = await tx.diningTable.findMany({ where: { archived: false }, select: { id: true, name: true } });
    if (live.some((t) => t.id !== exceptId && sameTableName(t.name, name)))
      throw new StoreError("DUPLICATE", `table ${name}`);
  }

  /** TABLE_OCCUPIED unless the table is Available with no open session. */
  private async requireIdle(tx: Tx, table: TableRow): Promise<void> {
    const open = await tx.tableSession.count({ where: { tableId: table.id, closedAt: null } });
    if (table.status !== "Available" || open > 0) throw new StoreError("TABLE_OCCUPIED", `table ${table.id}`);
  }

  /** A token no table (archived ones included) holds; a clash is retried up to TOKEN_ATTEMPTS times. */
  private async freshToken(tx: Tx): Promise<string> {
    for (let attempt = 0; attempt < TOKEN_ATTEMPTS; attempt++) {
      const token = newQrToken();
      if (!(await tx.diningTable.findUnique({ where: { qrToken: token }, select: { id: true } }))) return token;
    }
    throw new Error("could not draw an unused table token");
  }

  private async requirePromotion(tx: Tx, id: string): Promise<void> {
    const found = await tx.promotion.findUnique({ where: { id }, select: { id: true } });
    if (!found) throw new StoreError("NOT_FOUND", `promotion ${id}`);
  }

  private async requireUniqueCode(tx: Tx, code: string, exceptId?: string): Promise<void> {
    const taken = await this.promoByCode(tx, code);
    if (taken && taken.id !== exceptId) throw new StoreError("DUPLICATE", `promo ${code}`);
  }

  private async requireEmployee(tx: Tx, id: string): Promise<EmployeeRow> {
    const employee = await tx.employee.findUnique({ where: { id } });
    if (!employee) throw new StoreError("NOT_FOUND", `employee ${id}`);
    return employee;
  }

  /** LAST_OWNER when `employee` is the only Owner. */
  private async requireAnotherOwner(tx: Tx, employee: EmployeeRow): Promise<void> {
    if (employee.role !== "Owner") return;
    const others = await tx.employee.count({ where: { role: "Owner", id: { not: employee.id } } });
    if (others === 0) throw new StoreError("LAST_OWNER", "There must be at least one Owner");
  }
}
