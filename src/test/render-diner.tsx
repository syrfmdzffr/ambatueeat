// Test helper: renders UI against an in-memory BrowserStore and a browser bus, through the same
// useStore/useBus context the app uses. The store publishes its writes on the bus.
import { render, type RenderResult } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import { StoreContextProvider } from "@/data/store-provider";
import { createBrowserBus, type BrowserBus } from "@/realtime/browser-bus";

const openBuses = new Set<BrowserBus>();

afterEach(() => {
  for (const bus of openBuses) bus.close();
  openBuses.clear();
});

export interface RenderWithStoreOptions {
  /** The store's clock. Defaults to the real one. */
  now?: () => Date;
}

export function renderWithStore(
  ui: ReactElement,
  opts: RenderWithStoreOptions = {},
): RenderResult & { store: BrowserStore; bus: BrowserBus } {
  // A unique channel per render, so stores in different tests never hear each other.
  const bus = createBrowserBus(`ambatueeat-test-${crypto.randomUUID()}`);
  openBuses.add(bus);
  const store = new BrowserStore({ storage: null, now: opts.now, bus });
  const result = render(
    <StoreContextProvider store={store} bus={bus}>
      {ui}
    </StoreContextProvider>,
  );
  const rerender = (next: ReactNode) =>
    result.rerender(
      <StoreContextProvider store={store} bus={bus}>
        {next}
      </StoreContextProvider>,
    );
  return { ...result, rerender, store, bus };
}
