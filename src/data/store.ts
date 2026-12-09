// The one data interface the UI talks to. Demo mode uses BrowserStore,
// real mode uses HttpStore (backed by PrismaStore on the server).
import { SplitError } from "@/domain/split";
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

export interface SessionView {
  session: TableSession;
  participants: Participant[];
  lines: CartLine[];
}

export interface OrderFilter {
  statuses?: OrderStatus[];
  /** ISO timestamp; only orders created at or after it. */
  since?: string;
  /** Only orders placed from this table session. */
  sessionId?: string;
}

export interface DataStore {
  listCategories(): Promise<Category[]>;
  listItems(): Promise<Item[]>;
  /** Marks a menu item available or sold out. NOT_FOUND for an unknown item. */
  setItemAvailable(itemId: string, available: boolean): Promise<void>;
  listTables(): Promise<DiningTable[]>;
  getTableByToken(token: string): Promise<DiningTable | null>;
  /** Returns the table's open session, or creates one. */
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
