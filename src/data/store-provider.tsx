"use client";
// Gives the UI its DataStore and EventBus. The server layout decides the mode
// (isDemoMode, fixed at build time by next.config.ts) and passes it in as `demo`:
//   demo  -> BrowserStore (memory + localStorage) + BroadcastChannel bus shared by tabs
//   real  -> HttpStore (/api routes) + SSE bus on /api/events
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createBrowserBus } from "@/realtime/browser-bus";
import type { EventBus } from "@/realtime/events";
import { createSseBus } from "@/realtime/sse-bus";
import { BrowserStore, STORAGE_KEY } from "./browser-store";
import { HttpStore } from "./http-store";
import type { DataStore } from "./store";

interface StoreContextValue {
  store: DataStore;
  bus: EventBus;
}

interface OwnedStoreContext extends StoreContextValue {
  /** Releases the bus (BroadcastChannel). The SSE bus closes itself when its last subscriber leaves. */
  close(): void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

/**
 * A BrowserStore that is built on its first method call rather than now. Rendering
 * (including the server prerender) never calls store methods, so the seed, its
 * `new Date()` and localStorage are only touched in the browser, from effects and handlers.
 * The proxy keeps BrowserStore's prototype, so `instanceof` and `reset()` still work.
 */
function lazyBrowserStore(make: () => BrowserStore): BrowserStore {
  let real: BrowserStore | null = null;
  return new Proxy(Object.create(BrowserStore.prototype) as BrowserStore, {
    get(_target, prop) {
      real ??= make();
      const v: unknown = Reflect.get(real, prop, real);
      return typeof v === "function" ? v.bind(real) : v;
    },
  });
}

function createStoreContext(demo: boolean): OwnedStoreContext {
  if (demo) {
    const bus = createBrowserBus("ambatueeat", { storageKey: STORAGE_KEY });
    return { store: lazyBrowserStore(() => new BrowserStore({ bus })), bus, close: () => bus.close() };
  }
  return { store: new HttpStore(), bus: createSseBus(), close: () => {} };
}

export function StoreProvider({ demo, children }: { demo: boolean; children: ReactNode }) {
  // Created once per mount; `demo` never changes for the life of the page.
  const [value] = useState(() => createStoreContext(demo));
  const pendingClose = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    // StrictMode (dev) runs cleanup then this effect again straight away; cancelling the
    // deferred close keeps the bus alive, while a real unmount lets it run.
    if (pendingClose.current !== null) clearTimeout(pendingClose.current);
    pendingClose.current = null;
    return () => {
      pendingClose.current = setTimeout(() => value.close(), 0);
    };
  }, [value]);

  return (
    <StoreContextProvider store={value.store} bus={value.bus}>
      {children}
    </StoreContextProvider>
  );
}

/**
 * Hands a given store and bus to useStore/useBus. StoreProvider renders it; tests use it directly
 * (src/test/render-diner.tsx) with a BrowserStore and bus they own. The caller closes the bus.
 */
export function StoreContextProvider({
  store,
  bus,
  children,
}: {
  store: DataStore;
  bus: EventBus;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ store, bus }), [store, bus]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

function useStoreContext(): StoreContextValue {
  const v = useContext(StoreContext);
  if (!v) throw new Error("useStore/useBus must be used inside <StoreProvider>.");
  return v;
}

export function useStore(): DataStore {
  return useStoreContext().store;
}

export function useBus(): EventBus {
  return useStoreContext().bus;
}
