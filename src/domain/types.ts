// Domain types shared by both stores and the UI.
// Money is integer sen (RM 12.90 = 1290). All timestamps are ISO strings.

export type Lang = "en" | "bm";
export type TableStatus = "Available" | "Occupied";
export type OrderStatus =
  | "PendingPayment"
  | "New"
  | "Cooking"
  | "Ready"
  | "Served"
  | "Cancelled";
export type Role = "Owner" | "FullTime" | "PartTime";

export interface Category {
  id: string;
  nameEn: string;
  nameBm: string;
  sortOrder: number;
}

export interface Item {
  id: string;
  categoryId: string;
  nameEn: string;
  nameBm: string;
  descEn: string;
  descBm: string;
  priceSen: number;
  imageUrl: string | null;
  halal: boolean;
  spiceLevel: 0 | 1 | 2 | 3;
  allergens: string[];
  prepTargetMin: number;
  available: boolean;
  /** Deleted while order history still names it: kept for history, hidden from menus and admin lists. */
  archived: boolean;
}

export interface DiningTable {
  id: string;
  name: string;
  qrToken: string;
  status: TableStatus;
  /** Deleted while orders or sessions still point at it: its token no longer opens a session. */
  archived: boolean;
}

export interface TableSession {
  id: string;
  tableId: string;
  openedAt: string;
  closedAt: string | null;
}

export interface Participant {
  id: string;
  sessionId: string;
  displayName: string;
}

export interface CartLine {
  sessionId: string;
  participantId: string;
  itemId: string;
  qty: number;
  remarks: string;
}

export interface Promotion {
  id: string;
  code: string;
  percent: number;
  validFrom: string;
  validTo: string;
  active: boolean;
}

export interface OrderItem {
  itemId: string;
  participantId: string | null;
  qty: number;
  unitPriceSen: number;
  remarks: string;
}

export interface Totals {
  subtotalSen: number;
  serviceSen: number;
  discountSen: number;
  totalSen: number;
}

export interface Order extends Totals {
  id: string;
  tableId: string;
  sessionId: string | null;
  status: OrderStatus;
  promoId: string | null;
  items: OrderItem[];
  createdAt: string;
  paidAt: string | null;
  cookingAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  cancelledAt: string | null;
}

export interface Employee {
  id: string;
  name: string;
  role: Role;
  type: "FullTime" | "PartTime";
  hourlyRateSen: number | null;
}

export type SplitMethod = "byItem" | "equal" | "onePays";

export interface BillShare {
  id: string;
  orderId: string;
  participantId: string;
  amountSen: number;
  method: SplitMethod;
  paidAt: string | null;
}
