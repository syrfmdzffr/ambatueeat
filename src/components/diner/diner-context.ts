"use client";
// What every diner screen reads: one DinerState, built by <DinerShell> from useStore()/useBus().
import { createContext, useContext } from "react";
import type { DataStore, SessionView } from "@/data/store";
import type {
  BillShare,
  Category,
  DiningTable,
  Item,
  Order,
  Participant,
  TableSession,
} from "@/domain/types";
import { tf, type Lang } from "@/i18n/dict";
import type { PaymentProvider } from "@/lib/env";

export interface DinerState {
  table: DiningTable;
  session: TableSession;
  me: Participant;
  view: SessionView;
  items: Item[];
  categories: Category[];
  /** listOrders({ sessionId }), newest first. */
  orders: Order[];
  /** Bill shares of the session's PendingPayment orders, by order id. */
  sharesByOrder: Record<string, BillShare[]>;
  tableToken: string;
  paymentKind: PaymentProvider;
  /** Reloads the session, orders, shares and menu availability. */
  refresh(): Promise<void>;
  /**
   * Runs a store write. SESSION_CLOSED flips the shell to <SessionEnded> (and is rethrown, so the
   * caller's flow stops; the caller is unmounted). Other errors are rethrown unchanged.
   */
  run<T>(fn: (store: DataStore) => Promise<T>): Promise<T>;
}

export const DinerContext = createContext<DinerState | null>(null);

/** The diner's table, session and data. Throws outside <DinerShell>. */
export function useDiner(): DinerState {
  const v = useContext(DinerContext);
  if (!v) throw new Error("useDiner must be used inside <DinerShell>.");
  return v;
}

/** "Table 4" / "Meja 4". Seed names are "Table N"; the prefix is dropped so BM does not read "Meja Table 4". */
export function tableLabel(table: Pick<DiningTable, "name">, lang: Lang): string {
  return tf("tableLabel", lang, { name: table.name.replace(/^table\s+/i, "") });
}
