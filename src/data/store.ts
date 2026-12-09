// The one data interface the UI talks to. Demo mode uses BrowserStore,
// real mode uses HttpStore (backed by PrismaStore on the server).
import type {
  CategoryInput,
  Checked,
  EmployeeInput,
  ItemInput,
  PromotionInput,
  TableInput,
} from "@/domain/admin-input";
import type { Insights, InsightsRange, KitchenStats, PublicPair } from "@/domain/insights";
import { newQrToken } from "@/domain/qr";
import { SplitError } from "@/domain/split";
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

export interface SessionView {
  session: TableSession;
  participants: Participant[];
  lines: CartLine[];
}

export interface OrderFilter {
  statuses?: OrderStatus[];
  /** ISO timestamp; only orders created at or after it. */
  since?: string;
  /** ISO timestamp, exclusive: only orders created before it. */
  until?: string;
  /** Only orders placed from this table session. */
  sessionId?: string;
}

export interface OrderPage {
  orders: Order[];
  /** How many orders match the filter, across every page. */
  total: number;
}

/** Largest page pageOrders serves. */
export const PAGE_LIMIT_MAX = 100;

export interface DataStore {
  listCategories(): Promise<Category[]>;
  listItems(): Promise<Item[]>;
  /** Marks a menu item available or sold out. NOT_FOUND for an unknown item; BAD_REQUEST for an archived one. */
  setItemAvailable(itemId: string, available: boolean): Promise<void>;
  /** Every table, archived ones included (history and the kitchen still name them). */
  listTables(): Promise<DiningTable[]>;
  /** Null for an unknown token or an archived table. */
  getTableByToken(token: string): Promise<DiningTable | null>;
  /** Returns the table's open session, or creates one. NOT_FOUND for an unknown or archived table. */
  openSession(tableId: string): Promise<TableSession>;
  /** displayName is trimmed and must be 1-40 characters (BAD_REQUEST). SESSION_CLOSED once the session closed. */
  joinSession(sessionId: string, displayName: string): Promise<Participant>;
  getSession(sessionId: string): Promise<SessionView>;
  /**
   * Sets one participant's line for an item; qty 0 removes it. qty must be a whole number 0-99
   * and remarks at most 200 characters (BAD_REQUEST). SESSION_CLOSED once the session closed;
   * ITEM_UNAVAILABLE when adding (qty > 0) an item that is sold out.
   */
  setCartLine(
    sessionId: string,
    participantId: string,
    itemId: string,
    qty: number,
    remarks?: string,
  ): Promise<void>;
  /** Case-insensitive lookup; does not check whether the promo is usable. */
  findPromo(code: string): Promise<Promotion | null>;
  /**
   * Creates a PendingPayment order from the session's cart and clears the cart.
   * SESSION_CLOSED once the session closed; ITEM_UNAVAILABLE if any cart item is sold out.
   */
  createOrder(sessionId: string, promoCode?: string): Promise<Order>;
  /**
   * PendingPayment -> New: sets paidAt and marks the table Occupied. For orders paid in one go:
   * SHARES_UNPAID when the order has any unpaid bill share (pay those with payBillShare).
   */
  markOrderPaid(orderId: string): Promise<Order>;
  /**
   * Served or Cancelled sets the table Available and closes the order's session, but only when
   * no other order on that table is still active (PendingPayment, New, Cooking or Ready).
   * -> New follows markOrderPaid's rule (SHARES_UNPAID).
   */
  updateOrderStatus(orderId: string, to: OrderStatus): Promise<Order>;
  getOrder(orderId: string): Promise<Order | null>;
  /** Newest first. */
  listOrders(filter?: OrderFilter): Promise<Order[]>;
  /**
   * Replaces the order's bill shares with a fresh split (see splitBill) between the order's session
   * participants, in join order. A 0-sen share is paid at once; when every share is 0 sen the order
   * moves PendingPayment -> New exactly like markOrderPaid. NOT_FOUND unknown order; BAD_TRANSITION order not PendingPayment;
   * SPLIT_LOCKED once a share above 0 sen is paid (real mode also: once a share has a ToyyibPay bill, a payment
   * in progress; see PaymentRefStore); BAD_REQUEST when the order has no session, the session has
   * no participants, or payerId is not in the session.
   */
  setBillShares(orderId: string, method: SplitMethod, payerId?: string): Promise<BillShare[]>;
  /** The order's shares in split order; [] when none. NOT_FOUND unknown order. */
  listBillShares(orderId: string): Promise<BillShare[]>;
  /**
   * Marks one share paid. Paying the last unpaid share moves the order PendingPayment -> New exactly
   * like markOrderPaid. NOT_FOUND unknown share; BAD_TRANSITION when the share is already paid or
   * the order is no longer PendingPayment.
   */
  payBillShare(shareId: string): Promise<{ share: BillShare; order: Order }>;

  // ---------------------------------------------------------------------------
  // Admin. Every write validates with src/domain/admin-input.ts (BAD_REQUEST) and stores the
  // normalised value. listItems and listTables still return archived rows.

  createCategory(input: CategoryInput): Promise<Category>;
  /** NOT_FOUND unknown category. */
  updateCategory(id: string, input: CategoryInput): Promise<Category>;
  /** IN_USE when any item (archived ones too) is in it; NOT_FOUND unknown category. */
  deleteCategory(id: string): Promise<void>;
  /** BAD_REQUEST for an unknown categoryId. The id is `item-<slug>[-n]`. */
  createItem(input: ItemInput): Promise<Item>;
  /** NOT_FOUND unknown item; BAD_REQUEST when it is archived or the categoryId is unknown. */
  updateItem(id: string, input: ItemInput): Promise<Item>;
  /**
   * An item any order names is archived (archived, not available); an unused one is removed
   * together with its cart lines. NOT_FOUND unknown item.
   */
  deleteItem(id: string): Promise<{ archived: boolean }>;
  /** Available, with a new token. DUPLICATE when a non-archived table has the name (any case). */
  createTable(input: TableInput): Promise<DiningTable>;
  /** Rename only; the token stays. DUPLICATE as above; NOT_FOUND unknown or archived table. */
  updateTable(id: string, input: TableInput): Promise<DiningTable>;
  /**
   * TABLE_OCCUPIED unless the table is Available with no open session. A table any order or
   * session points at is archived (its token stops working); one with no history is removed.
   * NOT_FOUND unknown or archived table.
   */
  deleteTable(id: string): Promise<{ archived: boolean }>;
  /** A new token; the old one stops working. TABLE_OCCUPIED as deleteTable; NOT_FOUND unknown or archived. */
  regenerateTableToken(id: string): Promise<DiningTable>;
  /** By code. */
  listPromotions(): Promise<Promotion[]>;
  /** DUPLICATE when another promotion has the code (any case). */
  createPromotion(input: PromotionInput): Promise<Promotion>;
  /** DUPLICATE as above; NOT_FOUND unknown promotion. */
  updatePromotion(id: string, input: PromotionInput): Promise<Promotion>;
  /** IN_USE when any order used it (switch it off instead); NOT_FOUND unknown promotion. */
  deletePromotion(id: string): Promise<void>;
  /** Owners first, then by name. */
  listEmployees(): Promise<Employee[]>;
  /** The id is `emp-<slug>[-n]`. New employees have no password. */
  createEmployee(input: EmployeeInput): Promise<Employee>;
  /** LAST_OWNER when it would demote the only Owner; NOT_FOUND unknown employee. */
  updateEmployee(id: string, input: EmployeeInput): Promise<Employee>;
  /** LAST_OWNER when it is the only Owner; NOT_FOUND unknown employee. */
  deleteEmployee(id: string): Promise<void>;
  /**
   * One page of listOrders(filter), newest first, with the total match count. BAD_REQUEST unless
   * offset is an integer >= 0 and limit an integer 1-100.
   */
  pageOrders(filter: OrderFilter, page: { offset: number; limit: number }): Promise<OrderPage>;

  // ---------------------------------------------------------------------------
  // Insights. Read-only aggregates on the store's own clock; real mode computes them on the
  // server, so the browser only ever receives the aggregate.

  /** Aggregates for the range on the store's own clock. BAD_REQUEST for an invalid range (insightWindows null). */
  getInsights(range: InsightsRange): Promise<Insights>;
  /** Public rules over the last 30 days (publicPairs of pairRules). Menu-level only. */
  getPairings(): Promise<PublicPair[]>;
  /** Average paid→ready today (Malaysia day) and how many orders became ready today. */
  getKitchenStats(): Promise<KitchenStats>;
}

/**
 * BAD_REQUEST: input out of bounds (see src/domain/limits.ts). The stores throw it, and the
 * HTTP layer also raises it for malformed bodies and queries; HttpStore rebuilds it.
 */
export const STORE_ERROR_CODES = [
  "EMPTY_CART",
  "PROMO_INVALID",
  "BAD_TRANSITION",
  "NOT_FOUND",
  "BAD_REQUEST",
  "SESSION_CLOSED",
  "ITEM_UNAVAILABLE",
  "SPLIT_LOCKED",
  "SHARES_UNPAID",
  /** No valid staff session (real mode). */
  "UNAUTHENTICATED",
  /** Signed in, but the role lacks the permission. */
  "FORBIDDEN",
  /** Something else still uses it (items in a category, orders on a promotion). */
  "IN_USE",
  /** A table name or promo code already taken. */
  "DUPLICATE",
  /** The table is not Available or has an open session. */
  "TABLE_OCCUPIED",
  /** The change would leave no Owner. */
  "LAST_OWNER",
] as const;

export type StoreErrorCode = (typeof STORE_ERROR_CODES)[number];

export function isStoreErrorCode(v: unknown): v is StoreErrorCode {
  return typeof v === "string" && (STORE_ERROR_CODES as readonly string[]).includes(v);
}

export class StoreError extends Error {
  readonly code: StoreErrorCode;

  constructor(code: StoreErrorCode, msg?: string) {
    super(msg ?? code);
    this.name = "StoreError";
    this.code = code;
  }
}

export function isStoreError(e: unknown, code?: StoreErrorCode): e is StoreError {
  return e instanceof StoreError && (code === undefined || e.code === code);
}

/** Runs splitBill, turning a SplitError (no participants, payer not at the table) into BAD_REQUEST. */
export function splitOrThrow<T>(split: () => T): T {
  try {
    return split();
  } catch (e) {
    if (e instanceof SplitError) throw new StoreError("BAD_REQUEST", e.message);
    throw e;
  }
}

/** The value of a passed check, or BAD_REQUEST naming the failing fields. */
export function checkedOrThrow<T>(c: Checked<T>): T {
  if (c.ok) return c.value;
  const fields = Object.entries(c.errors)
    .map(([field, issue]) => `${field} (${issue})`)
    .join(", ");
  throw new StoreError("BAD_REQUEST", `invalid ${fields}`);
}

/** Throws BAD_REQUEST unless offset is an integer >= 0 and limit an integer 1-PAGE_LIMIT_MAX. */
export function checkPage(page: { offset: number; limit: number }): void {
  const { offset, limit } = page;
  if (!Number.isInteger(offset) || offset < 0) throw new StoreError("BAD_REQUEST", "offset must be a whole number >= 0");
  if (!Number.isInteger(limit) || limit < 1 || limit > PAGE_LIMIT_MAX)
    throw new StoreError("BAD_REQUEST", `limit must be a whole number 1-${PAGE_LIMIT_MAX}`);
}

/** Lowercase ASCII words of `name` joined by "-" ("Nasi Lemak!" -> "nasi-lemak"); "" when it has none. */
export function slugOf(name: string): string {
  return (
    name
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g)
      ?.join("-") ?? ""
  );
}

/**
 * `${prefix}-${slug}`, then `-2`, `-3`... until `taken` does not hold it. A name with no ASCII
 * letters gets a random suffix instead.
 */
export function slugId(prefix: string, name: string, taken: (id: string) => boolean): string {
  const slug = slugOf(name) || newQrToken();
  const base = `${prefix}-${slug}`;
  if (!taken(base)) return base;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!taken(id)) return id;
  }
}

/** Table names clash ignoring case and surrounding space. */
export function sameTableName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Owners first, then by name. */
export function sortEmployees(employees: Employee[]): Employee[] {
  const rank = (e: Employee) => (e.role === "Owner" ? 0 : 1);
  return [...employees].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
}
