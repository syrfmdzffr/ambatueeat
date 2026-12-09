"use client";
// The diner app's frame for one table: finds the table from its QR token, opens (or reuses) its
// session, asks for a name, then shows the header, the current tab and the tab bar. Everything
// the screens need comes from here through useDiner(); the shell talks only to useStore/useBus.
import { Clock, Menu as MenuIcon, ReceiptText, RotateCcw, ShoppingCart } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { LangToggle } from "@/components/ui/lang-toggle";
import { TabBar, type TabBarItem } from "@/components/ui/tab-bar";
import { isStoreError, type DataStore, type SessionView } from "@/data/store";
import { useBus, useStore } from "@/data/store-provider";
import type { BillShare, Category, DiningTable, Item, Order, TableSession } from "@/domain/types";
import { t } from "@/i18n/dict";
import { useLang } from "@/i18n/use-lang";
import { DEMO_TABLE_ID, ensureCoDiners, rememberedCoDinerIds, startCoDinerAutoPay } from "@/demo/co-diners";
import { clientPaymentKind, isDemoMode } from "@/lib/env";
import type { AppEvent } from "@/realtime/events";
import { DinerContext, tableLabel, type DinerState } from "./diner-context";
import { JoinForm } from "./join-form";
import { SessionEnded } from "./session-ended";
import { TableNotFound } from "./table-not-found";
import { rememberedDinerName, useParticipant } from "./use-participant";

interface SessionData {
  table: DiningTable;
  session: TableSession;
  view: SessionView;
  items: Item[];
  categories: Category[];
  orders: Order[];
  sharesByOrder: Record<string, BillShare[]>;
}

type Loaded =
  | { kind: "loading" }
  | { kind: "notFound" }
  | { kind: "error" }
  | { kind: "session"; data: SessionData };

async function loadSession(store: DataStore, table: DiningTable, sessionId: string): Promise<SessionData> {
  const [view, items, categories, orders] = await Promise.all([
    store.getSession(sessionId),
    store.listItems(),
    store.listCategories(),
    store.listOrders({ sessionId }),
  ]);
  const pending = orders.filter((o) => o.status === "PendingPayment");
  const shares = await Promise.all(pending.map((o) => store.listBillShares(o.id)));
  const sharesByOrder: Record<string, BillShare[]> = {};
  pending.forEach((o, i) => (sharesByOrder[o.id] = shares[i]));
  return { table, session: view.session, view, items, categories, orders, sharesByOrder };
}

/** Demo mode's demo table has simulated co-diners (see src/demo/co-diners.ts). */
function hasCoDiners(table: DiningTable): boolean {
  return isDemoMode() && table.id === DEMO_TABLE_ID;
}

/** The table's open session (a new one when the last closed), with the demo co-diners in it. */
async function openTableSession(store: DataStore, table: DiningTable): Promise<TableSession> {
  const session = await store.openSession(table.id);
  if (hasCoDiners(table)) await ensureCoDiners(store, session.id);
  return session;
}

/** Steps 1-3: table by token, then its open session (a new one when the last closed). */
async function loadTable(store: DataStore, tableToken: string): Promise<SessionData | null> {
  const table = await store.getTableByToken(tableToken);
  if (!table) return null;
  const session = await openTableSession(store, table);
  return loadSession(store, table, session.id);
}

/**
 * Runs loads and reports whether each one is still the latest when it settles, so a slow
 * earlier response never overwrites a newer one.
 */
function createLatestOnly() {
  let seq = 0;
  return async <T,>(load: () => Promise<T>): Promise<{ current: boolean; value: T }> => {
    const mine = ++seq;
    try {
      const value = await load();
      return { current: mine === seq, value };
    } catch (error) {
      throw { current: mine === seq, error };
    }
  };
}

export function DinerShell({ tableToken, children }: { tableToken: string; children: ReactNode }) {
  const store = useStore();
  const bus = useBus();
  const [lang] = useLang();
  const pathname = usePathname();
  const [loaded, setLoaded] = useState<Loaded>({ kind: "loading" });
  /** Set by a SESSION_CLOSED from run() for this session id, before any event says so. */
  const [closedSessionId, setClosedSessionId] = useState<string | null>(null);
  const [latest] = useState(createLatestOnly);

  const data = loaded.kind === "session" ? loaded.data : null;
  const sessionId = data?.session.id ?? null;
  const { me, join } = useParticipant(sessionId, data?.view ?? null);

  // Only the latest load may write state, so a slow earlier response never overwrites a newer one.
  const apply = useCallback(
    (load: () => Promise<SessionData | null>): Promise<void> =>
      latest(load).then(
        (r) => {
          if (r.current) setLoaded(r.value ? { kind: "session", data: r.value } : { kind: "notFound" });
        },
        (r: { current: boolean; error: unknown }) => {
          if (!r.current) return;
          console.error("[diner] load failed", r.error);
          setLoaded({ kind: "error" });
        },
      ),
    [latest],
  );

  const reloadTable = useCallback(() => apply(() => loadTable(store, tableToken)), [apply, store, tableToken]);

  const table = data?.table ?? null;
  /** Reloads the current session; from the token when there is none yet. */
  const refresh = useCallback(
    () => (table && sessionId ? apply(() => loadSession(store, table, sessionId)) : reloadTable()),
    [apply, reloadTable, store, table, sessionId],
  );

  useEffect(() => {
    // State is only set once the store answers (in apply's promise callbacks).
    void reloadTable();
  }, [reloadTable]);

  const onEvent = useEffectEvent((e: AppEvent) => {
    switch (e.type) {
      case "demo.reset":
        // Every session is gone: open a fresh one and ask for a name again.
        void reloadTable();
        return;
      case "cart.changed":
      case "bill.changed":
        if (sessionId && e.sessionId === sessionId) void refresh();
        return;
      case "order.changed":
        if (sessionId && e.order.sessionId === sessionId) void refresh();
        return;
    }
  });

  useEffect(() => bus.subscribe((e) => onEvent(e)), [bus]);

  const run = useCallback(
    async <T,>(fn: (s: DataStore) => Promise<T>): Promise<T> => {
      try {
        return await fn(store);
      } catch (err) {
        if (sessionId && isStoreError(err, "SESSION_CLOSED")) setClosedSessionId(sessionId);
        throw err;
      }
    },
    [store, sessionId],
  );

  const startNewOrder = useCallback(async () => {
    if (!table) return reloadTable();
    // openSession gives a fresh session now that the old one is closed.
    const session = await openTableSession(store, table);
    await apply(() => loadSession(store, table, session.id));
  }, [apply, reloadTable, store, table]);

  const onJoin = useCallback(
    async (name: string) => {
      try {
        await join(name);
      } catch (err) {
        if (sessionId && isStoreError(err, "SESSION_CLOSED")) {
          setClosedSessionId(sessionId);
          return;
        }
        throw err;
      }
      await refresh();
    },
    [join, refresh, sessionId],
  );

  const ended = data !== null && (data.view.session.closedAt !== null || closedSessionId === data.session.id);

  const state = useMemo<DinerState | null>(
    () =>
      data && me && !ended
        ? {
            table: data.table,
            session: data.session,
            me,
            view: data.view,
            items: data.items,
            categories: data.categories,
            orders: data.orders,
            sharesByOrder: data.sharesByOrder,
            tableToken,
            paymentKind: clientPaymentKind(),
            refresh,
            run,
          }
        : null,
    [data, me, ended, tableToken, refresh, run],
  );

  // Demo table: Zahid and Nabil pay their shares after the diner pays theirs.
  const autoPay = state !== null && hasCoDiners(state.table) ? state.session.id : null;
  useEffect(() => {
    if (!autoPay) return;
    // ensureCoDiners remembered their ids when the session was opened.
    return startCoDinerAutoPay({ store, bus, sessionId: autoPay, coDinerIds: rememberedCoDinerIds(autoPay) });
  }, [store, bus, autoPay]);

  if (loaded.kind === "loading") return <DinerLoading />;
  if (loaded.kind === "notFound") return <DinerFrame><TableNotFound /></DinerFrame>;
  if (loaded.kind === "error")
    return (
      <DinerFrame>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
          <p role="alert" className="font-semibold">
            {t("genericError", lang)}
          </p>
          <Button variant="dark" onClick={() => void reloadTable()}>
            <RotateCcw aria-hidden size={18} />
            {t("retry", lang)}
          </Button>
        </div>
      </DinerFrame>
    );

  const header = <DinerHeader label={tableLabel(loaded.data.table, lang)} />;

  if (ended)
    return (
      <DinerFrame header={header}>
        <SessionEnded onStartNew={startNewOrder} />
      </DinerFrame>
    );
  if (!state)
    return (
      <DinerFrame header={header}>
        <JoinForm key={loaded.data.session.id} initialName={rememberedDinerName()} onJoin={onJoin} />
      </DinerFrame>
    );

  const base = `/t/${tableToken}`;
  const cartQty = state.view.lines.reduce((n, l) => n + l.qty, 0);
  const tabs: TabBarItem[] = [
    { href: base, label: t("navMenu", lang), icon: MenuIcon },
    { href: `${base}/cart`, label: t("navCart", lang), icon: ShoppingCart, badge: cartQty },
    { href: `${base}/order`, label: t("navMyOrder", lang), icon: Clock },
    { href: `${base}/bill`, label: t("navBill", lang), icon: ReceiptText },
  ];

  return (
    <DinerContext.Provider value={state}>
      <DinerFrame header={header}>
        <main className="flex flex-1 flex-col">{children}</main>
        <TabBar
          items={tabs}
          activeHref={pathname.replace(/\/$/, "")}
          label="Main"
          className="sticky bottom-0 z-10 px-2"
        />
      </DinerFrame>
    </DinerContext.Provider>
  );
}

/** Phone-width column on a white base; on wide screens it sits centred. */
function DinerFrame({ header, children }: { header?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col bg-bg">
      {header}
      {children}
    </div>
  );
}

/** "AmbatueEat · [Table 4]" with the language switch. Screens render their own <h1> below it. */
function DinerHeader({ label }: { label: string }) {
  return (
    <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
      <p className="text-xs font-bold text-muted">
        AmbatueEat · <span className="rounded-md bg-brand px-1.5 py-px text-ink">{label}</span>
      </p>
      <LangToggle />
    </header>
  );
}

/** Shown while the table loads, and as the Suspense fallback in the route layout. */
export function DinerLoading() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center bg-bg" aria-busy="true">
      <span
        aria-hidden
        className="size-8 animate-spin rounded-full border-[3px] border-line border-t-brand motion-reduce:animate-none"
      />
    </div>
  );
}
