// Test helper: renders <KitchenBoard> against an in-memory BrowserStore whose clock the test
// controls. The store and the board read the same mutable clock, and the chime is a fake.
import { screen, waitFor, within } from "@testing-library/react";
import { expect, vi } from "vitest";
import { KitchenBoard } from "@/components/kitchen/kitchen-board";
import type { Chime } from "@/components/kitchen/sound";
import type { BrowserStore } from "@/data/browser-store";
import type { Order } from "@/domain/types";
import { renderWithStore } from "./render-diner";

/** 7:00 PM on 9 Dec 2026 in Kuala Lumpur. */
export const KITCHEN_NOW = new Date("2026-12-09T11:00:00.000Z");

export interface RenderKitchenOptions {
  /** Shared by the store and the board; set `clock.now` to move time. Defaults to KITCHEN_NOW. */
  clock?: { now: Date };
  chime?: Chime;
  /** Runs against the (already seeded) store before the board renders. */
  before?(store: BrowserStore): Promise<void>;
}

export async function renderKitchen(opts: RenderKitchenOptions = {}) {
  const clock = opts.clock ?? { now: new Date(KITCHEN_NOW) };
  const chime: Chime = opts.chime ?? { play: vi.fn(async () => {}), prime: vi.fn() };
  const now = () => clock.now;
  const r = renderWithStore(<div />, { now });
  // Seed at the starting clock, so a `before` that moves the clock back does not reseed later.
  await r.store.listTables();
  await opts.before?.(r.store);
  r.rerender(<KitchenBoard now={now} chime={chime} />);
  await waitFor(() => {
    const first = screen.getAllByRole("region")[0];
    expect(within(first).getAllByRole("article").length).toBeGreaterThan(0);
  });
  return { ...r, chime, clock };
}

/**
 * Places and pays an order on the first Available table, as one diner named "Test".
 * Defaults to one Teh Tarik.
 */
export async function placePaidOrder(
  store: BrowserStore,
  dishes: [itemId: string, qty: number][] = [["item-teh-tarik", 1]],
): Promise<Order> {
  const table = (await store.listTables()).find((t) => t.status === "Available");
  if (!table) throw new Error("no Available table");
  const session = await store.openSession(table.id);
  const me = await store.joinSession(session.id, "Test");
  for (const [itemId, qty] of dishes) await store.setCartLine(session.id, me.id, itemId, qty);
  const order = await store.createOrder(session.id);
  return store.markOrderPaid(order.id);
}
