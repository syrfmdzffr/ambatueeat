// Real-mode DataStore in the browser: calls the /api route handlers (backed by PrismaStore).
// An error body of `{ error: code }` is rebuilt as StoreError(code); anything else is a plain Error.
import type {
  BillShare,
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
import type {
  CategoryInput,
  EmployeeInput,
  ItemInput,
  PromotionInput,
  TableInput,
} from "@/domain/admin-input";
import type { Insights, InsightsRange, KitchenStats, PublicPair } from "@/domain/insights";
import { TABLE_PARAM, currentTableToken } from "@/lib/table-scope";
import {
  StoreError,
  checkPage,
  isStoreErrorCode,
  type DataStore,
  type OrderFilter,
  type OrderPage,
  type SessionView,
} from "./store";

const seg = encodeURIComponent;

/**
 * One JSON call to the API with the browser's same-origin cookies (the staff session).
 * An error body of `{ error: code }` with a StoreError code throws StoreError(code); any other
 * failure, or a success body that is not JSON, throws a plain Error.
 */
export async function apiRequest<T>(method: string, url: string, body?: unknown): Promise<T> {
  // Read fetch at call time, so tests and polyfills installed later are honoured.
  const res = await fetch(url, {
    method,
    headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
  });
  let data: unknown = null;
  let parsed = true;
  try {
    data = await res.json();
  } catch {
    parsed = false;
  }
  if (!res.ok) {
    const code = parsed && typeof data === "object" && data !== null ? (data as { error?: unknown }).error : undefined;
    if (isStoreErrorCode(code)) throw new StoreError(code);
    throw new Error(`${method} ${url} failed with HTTP ${res.status}`);
  }
  if (!parsed) throw new Error(`${method} ${url} returned a body that is not JSON`);
  return data as T;
}

/** The query for an OrderFilter, or null when the filter matches nothing (as in the stores). */
function orderQuery(filter: OrderFilter): URLSearchParams | null {
  // An empty status list or an unparseable `since` / `until` matches nothing
  // (the API would answer BAD_REQUEST for the latter).
  if (filter.statuses?.length === 0) return null;
  if (filter.since !== undefined && Number.isNaN(Date.parse(filter.since))) return null;
  if (filter.until !== undefined && Number.isNaN(Date.parse(filter.until))) return null;
  const q = new URLSearchParams();
  for (const s of filter.statuses ?? []) q.append("status", s);
  if (filter.since !== undefined) q.set("since", filter.since);
  if (filter.until !== undefined) q.set("until", filter.until);
  if (filter.sessionId !== undefined) q.set("session", filter.sessionId);
  return q;
}

export interface HttpStoreOptions {
  /**
   * The QR token of the diner's table, sent as `?table=` on the calls scoped to one table (bill
   * shares), or null off a diner page. Default: read from the page path (currentTableToken).
   */
  tableToken?: () => string | null;
}

export class HttpStore implements DataStore {
  private readonly tableToken: () => string | null;

  /** baseUrl is prefixed to every "/api/..." path; "" means same origin. */
  constructor(
    private readonly baseUrl = "",
    opts: HttpStoreOptions = {},
  ) {
    this.tableToken = opts.tableToken ?? currentTableToken;
  }

  /** The bill-share path for an order, with the table token when there is one. */
  private sharesPath(orderId: string): string {
    const token = this.tableToken();
    const path = `/api/orders/${seg(orderId)}/shares`;
    return token === null ? path : `${path}?${new URLSearchParams({ [TABLE_PARAM]: token })}`;
  }

  private request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return apiRequest<T>(method, `${this.baseUrl}${path}`, body);
  }

  private async menu(): Promise<{ categories: Category[]; items: Item[] }> {
    return this.request("GET", "/api/menu");
  }

  async listCategories(): Promise<Category[]> {
    return (await this.menu()).categories;
  }

  async listItems(): Promise<Item[]> {
    return (await this.menu()).items;
  }

  async setItemAvailable(itemId: string, available: boolean): Promise<void> {
    await this.request("PUT", `/api/items/${seg(itemId)}/availability`, { available });
  }

  listTables(): Promise<DiningTable[]> {
    return this.request("GET", "/api/tables");
  }

  getTableByToken(token: string): Promise<DiningTable | null> {
    return this.request("GET", `/api/tables?${new URLSearchParams({ token })}`);
  }

  openSession(tableId: string): Promise<TableSession> {
    return this.request("POST", "/api/sessions", { tableId });
  }

  joinSession(sessionId: string, displayName: string): Promise<Participant> {
    return this.request("POST", `/api/sessions/${seg(sessionId)}/participants`, { displayName });
  }

  getSession(sessionId: string): Promise<SessionView> {
    return this.request("GET", `/api/sessions/${seg(sessionId)}`);
  }

  async setCartLine(
    sessionId: string,
    participantId: string,
    itemId: string,
    qty: number,
    remarks?: string,
  ): Promise<void> {
    // Sent as given: the API answers BAD_REQUEST for anything but a whole number 0-99, like the stores
    // (NaN serialises to null, which the API refuses too).
    await this.request("PUT", `/api/sessions/${seg(sessionId)}/cart`, { participantId, itemId, qty, remarks });
  }

  findPromo(code: string): Promise<Promotion | null> {
    // The API refuses an empty code; no promo has one.
    if (code.trim() === "") return Promise.resolve(null);
    return this.request("GET", `/api/promos?${new URLSearchParams({ code })}`);
  }

  createOrder(sessionId: string, promoCode?: string): Promise<Order> {
    return this.request("POST", "/api/orders", { sessionId, promoCode });
  }

  markOrderPaid(orderId: string): Promise<Order> {
    return this.request("POST", `/api/orders/${seg(orderId)}/pay`);
  }

  updateOrderStatus(orderId: string, to: OrderStatus): Promise<Order> {
    return this.request("POST", `/api/orders/${seg(orderId)}/status`, { status: to });
  }

  async getOrder(orderId: string): Promise<Order | null> {
    try {
      return await this.request<Order>("GET", `/api/orders/${seg(orderId)}`);
    } catch (e) {
      if (e instanceof StoreError && e.code === "NOT_FOUND") return null;
      throw e;
    }
  }

  listOrders(filter: OrderFilter = {}): Promise<Order[]> {
    const q = orderQuery(filter);
    if (q === null) return Promise.resolve([]);
    const qs = q.toString();
    return this.request("GET", qs ? `/api/orders?${qs}` : "/api/orders");
  }

  setBillShares(orderId: string, method: SplitMethod, payerId?: string): Promise<BillShare[]> {
    return this.request("PUT", this.sharesPath(orderId), { method, payerId });
  }

  listBillShares(orderId: string): Promise<BillShare[]> {
    return this.request("GET", this.sharesPath(orderId));
  }

  payBillShare(shareId: string): Promise<{ share: BillShare; order: Order }> {
    return this.request("POST", `/api/bill-shares/${seg(shareId)}/pay`);
  }

  // Admin (staff routes: the session cookie decides who may call them).

  createCategory(input: CategoryInput): Promise<Category> {
    return this.request("POST", "/api/categories", input);
  }

  updateCategory(id: string, input: CategoryInput): Promise<Category> {
    return this.request("PUT", `/api/categories/${seg(id)}`, input);
  }

  async deleteCategory(id: string): Promise<void> {
    await this.request("DELETE", `/api/categories/${seg(id)}`);
  }

  createItem(input: ItemInput): Promise<Item> {
    return this.request("POST", "/api/items", input);
  }

  updateItem(id: string, input: ItemInput): Promise<Item> {
    return this.request("PUT", `/api/items/${seg(id)}`, input);
  }

  deleteItem(id: string): Promise<{ archived: boolean }> {
    return this.request("DELETE", `/api/items/${seg(id)}`);
  }

  createTable(input: TableInput): Promise<DiningTable> {
    return this.request("POST", "/api/tables", input);
  }

  updateTable(id: string, input: TableInput): Promise<DiningTable> {
    return this.request("PUT", `/api/tables/${seg(id)}`, input);
  }

  deleteTable(id: string): Promise<{ archived: boolean }> {
    return this.request("DELETE", `/api/tables/${seg(id)}`);
  }

  regenerateTableToken(id: string): Promise<DiningTable> {
    return this.request("POST", `/api/tables/${seg(id)}/token`);
  }

  listPromotions(): Promise<Promotion[]> {
    return this.request("GET", "/api/promotions");
  }

  createPromotion(input: PromotionInput): Promise<Promotion> {
    return this.request("POST", "/api/promotions", input);
  }

  updatePromotion(id: string, input: PromotionInput): Promise<Promotion> {
    return this.request("PUT", `/api/promotions/${seg(id)}`, input);
  }

  async deletePromotion(id: string): Promise<void> {
    await this.request("DELETE", `/api/promotions/${seg(id)}`);
  }

  listEmployees(): Promise<Employee[]> {
    return this.request("GET", "/api/staff");
  }

  createEmployee(input: EmployeeInput): Promise<Employee> {
    return this.request("POST", "/api/staff", input);
  }

  updateEmployee(id: string, input: EmployeeInput): Promise<Employee> {
    return this.request("PUT", `/api/staff/${seg(id)}`, input);
  }

  async deleteEmployee(id: string): Promise<void> {
    await this.request("DELETE", `/api/staff/${seg(id)}`);
  }

  async pageOrders(filter: OrderFilter, page: { offset: number; limit: number }): Promise<OrderPage> {
    // Bad paging is refused here as in the stores, even for a filter that matches nothing.
    checkPage(page);
    const q = orderQuery(filter);
    if (q === null) return { orders: [], total: 0 };
    q.set("offset", String(page.offset));
    q.set("limit", String(page.limit));
    return this.request("GET", `/api/order-history?${q}`);
  }

  getInsights(range: InsightsRange): Promise<Insights> {
    const q = new URLSearchParams("preset" in range ? { range: range.preset } : { from: range.from, to: range.to });
    return this.request("GET", `/api/insights?${q}`);
  }

  async getPairings(): Promise<PublicPair[]> {
    return (await this.request<{ pairs: PublicPair[] }>("GET", "/api/pairs")).pairs;
  }

  getKitchenStats(): Promise<KitchenStats> {
    return this.request("GET", "/api/kitchen-stats");
  }
}
