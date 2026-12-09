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
  listTables(): Promise<DiningTable[]>;
  getTableByToken(token: string): Promise<DiningTable | null>;
  /** Returns the table's open session, or creates one. */
  openSession(tableId: string): Promise<TableSession>;
  joinSession(sessionId: string, displayName: string): Promise<Participant>;
  getSession(sessionId: string): Promise<SessionView>;
  /** Sets one participant's line for an item; qty 0 removes it. */
  setCartLine(
    sessionId: string,
    participantId: string,
    itemId: string,
    qty: number,
    remarks?: string,
  ): Promise<void>;
  /** Case-insensitive lookup; does not check whether the promo is usable. */
  findPromo(code: string): Promise<Promotion | null>;
  /** Creates a PendingPayment order from the session's cart and clears the cart. */
  createOrder(sessionId: string, promoCode?: string): Promise<Order>;
  /** PendingPayment -> New: sets paidAt and marks the table Occupied. */
  markOrderPaid(orderId: string): Promise<Order>;
  /** Served sets the table Available and closes the session. */
  updateOrderStatus(orderId: string, to: OrderStatus): Promise<Order>;
  getOrder(orderId: string): Promise<Order | null>;
  /** Newest first. */
  listOrders(filter?: OrderFilter): Promise<Order[]>;
}

/**
 * BAD_REQUEST is raised by the HTTP layer (malformed body or query) and rebuilt by HttpStore;
 * the stores themselves never throw it.
 */
export const STORE_ERROR_CODES = [
  "EMPTY_CART",
  "PROMO_INVALID",
  "BAD_TRANSITION",
  "NOT_FOUND",
  "BAD_REQUEST",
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
