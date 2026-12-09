// Test helper: renders UI against an in-memory BrowserStore and a browser bus, through the same
// useStore/useBus context the app uses. The store publishes its writes on the bus.
import { render, screen, type RenderResult } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { afterEach } from "vitest";
import { DinerShell } from "@/components/diner/diner-shell";
import { PARTICIPANT_KEY } from "@/components/diner/use-participant";
import { BrowserStore } from "@/data/browser-store";
import { StoreContextProvider } from "@/data/store-provider";
import type { Participant, TableSession } from "@/domain/types";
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

export interface RenderDinerOptions extends RenderWithStoreOptions {
  /** My display name. Defaults to "Aina". */
  name?: string;
  /** Others who join the session before me, or after me when `othersFirst` is false. */
  others?: string[];
  /** Others join before me (default false: I join first). */
  othersFirst?: boolean;
  /** Runs against the store before the shell renders (for example to mark a dish sold out). */
  before?(store: BrowserStore, ctx: { session: TableSession; me: Participant; others: Participant[] }): Promise<void>;
}

/**
 * Renders `ui` inside <DinerShell> for the first Available table, already joined as `name`
 * (the participant id is remembered the way the join form does it). Resolves once the tab bar
 * shows. The test file must vi.mock("next/navigation").
 */
export async function renderDiner(ui: ReactElement, opts: RenderDinerOptions = {}) {
  const r = renderWithStore(<div />, opts);
  const { store } = r;
  const table = (await store.listTables()).find((t) => t.status === "Available")!;
  const session = await store.openSession(table.id);
  const others: Participant[] = [];
  const joinOthers = async () => {
    for (const n of opts.others ?? []) others.push(await store.joinSession(session.id, n));
  };
  if (opts.othersFirst) await joinOthers();
  const me = await store.joinSession(session.id, opts.name ?? "Aina");
  if (!opts.othersFirst) await joinOthers();
  localStorage.setItem(PARTICIPANT_KEY(session.id), me.id);
  await opts.before?.(store, { session, me, others });
  r.rerender(<DinerShell tableToken={table.qrToken}>{ui}</DinerShell>);
  await screen.findByRole("navigation", { name: "Main" });
  return { ...r, table, session, me, others };
}
