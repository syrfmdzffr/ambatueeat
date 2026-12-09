// The one data interface the UI talks to. Demo mode uses BrowserStore,
// real mode uses HttpStore (backed by PrismaStore on the server).
import type {
  CartLine,
  Category,
  DiningTable,
  Item,
  Order,
  OrderStatus,
  Participant,
  Promotion,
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
  /** PendingPayment -> New: sets paidAt and marks the table Occupied. */
  markOrderPaid(orderId: string): Promise<Order>;
  /**
   * Served or Cancelled sets the table Available and closes the order's session, but only when
   * no other order on that table is still active (PendingPayment, New, Cooking or Ready).
   */
  updateOrderStatus(orderId: string, to: OrderStatus): Promise<Order>;
  getOrder(orderId: string): Promise<Order | null>;
  /** Newest first. */
  listOrders(filter?: OrderFilter): Promise<Order[]>;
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
