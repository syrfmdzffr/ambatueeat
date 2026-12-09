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
import {
  StoreError,
  isStoreErrorCode,
  type DataStore,
  type OrderFilter,
  type OrderPage,
  type SessionView,
} from "./store";

const seg = encodeURIComponent;

export class HttpStore implements DataStore {
  /** baseUrl is prefixed to every "/api/..." path; "" means same origin. */
  constructor(private readonly baseUrl = "") {}

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    // Read fetch at call time, so tests and polyfills installed later are honoured.
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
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
      throw new Error(`${method} ${path} failed with HTTP ${res.status}`);
    }
    if (!parsed) throw new Error(`${method} ${path} returned a body that is not JSON`);
    return data as T;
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
    // Same as the stores: an empty status list or an unparseable `since` matches nothing
    // (the API would answer BAD_REQUEST for the latter).
    if (filter.statuses?.length === 0) return Promise.resolve([]);
    if (filter.since !== undefined && Number.isNaN(Date.parse(filter.since))) return Promise.resolve([]);
    const q = new URLSearchParams();
    for (const s of filter.statuses ?? []) q.append("status", s);
    if (filter.since !== undefined) q.set("since", filter.since);
    if (filter.sessionId !== undefined) q.set("session", filter.sessionId);
    const qs = q.toString();
    return this.request("GET", qs ? `/api/orders?${qs}` : "/api/orders");
  }

  setBillShares(orderId: string, method: SplitMethod, payerId?: string): Promise<BillShare[]> {
    return this.request("PUT", `/api/orders/${seg(orderId)}/shares`, { method, payerId });
  }

  listBillShares(orderId: string): Promise<BillShare[]> {
    return this.request("GET", `/api/orders/${seg(orderId)}/shares`);
  }

  payBillShare(shareId: string): Promise<{ share: BillShare; order: Order }> {
    return this.request("POST", `/api/bill-shares/${seg(shareId)}/pay`);
  }

  // Admin methods land in HttpStore in plan 4 task 5; the contract skips them until then.
  async createCategory(): Promise<Category> {
    throw new Error("plan 4 task 5");
  }

  async updateCategory(): Promise<Category> {
    throw new Error("plan 4 task 5");
  }

  async deleteCategory(): Promise<void> {
    throw new Error("plan 4 task 5");
  }

  async createItem(): Promise<Item> {
    throw new Error("plan 4 task 5");
  }

  async updateItem(): Promise<Item> {
    throw new Error("plan 4 task 5");
  }

  async deleteItem(): Promise<{ archived: boolean }> {
    throw new Error("plan 4 task 5");
  }

  async createTable(): Promise<DiningTable> {
    throw new Error("plan 4 task 5");
  }

  async updateTable(): Promise<DiningTable> {
    throw new Error("plan 4 task 5");
  }

  async deleteTable(): Promise<{ archived: boolean }> {
    throw new Error("plan 4 task 5");
  }

  async regenerateTableToken(): Promise<DiningTable> {
    throw new Error("plan 4 task 5");
  }

  async listPromotions(): Promise<Promotion[]> {
    throw new Error("plan 4 task 5");
  }

  async createPromotion(): Promise<Promotion> {
    throw new Error("plan 4 task 5");
  }

  async updatePromotion(): Promise<Promotion> {
    throw new Error("plan 4 task 5");
  }

  async deletePromotion(): Promise<void> {
    throw new Error("plan 4 task 5");
  }

  async listEmployees(): Promise<Employee[]> {
    throw new Error("plan 4 task 5");
  }

  async createEmployee(): Promise<Employee> {
    throw new Error("plan 4 task 5");
  }

  async updateEmployee(): Promise<Employee> {
    throw new Error("plan 4 task 5");
  }

  async deleteEmployee(): Promise<void> {
    throw new Error("plan 4 task 5");
  }

  async pageOrders(): Promise<OrderPage> {
    throw new Error("plan 4 task 5");
  }
}
