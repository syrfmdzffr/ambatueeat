import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BrowserStore } from "@/data/browser-store";
import { StoreContextProvider } from "@/data/store-provider";
import type { Order } from "@/domain/types";
import { createBrowserBus, type BrowserBus } from "@/realtime/browser-bus";
import { useKitchenOrders } from "./use-kitchen-orders";

const KITCHEN_NOW = new Date("2026-12-09T11:00:00.000Z"); // 7pm in Kuala Lumpur

const buses: BrowserBus[] = [];
afterEach(() => {
  for (const b of buses.splice(0)) b.close();
  vi.restoreAllMocks();
});

function setup(onArrive?: (orders: Order[]) => void) {
  const bus = createBrowserBus(`ambatueeat-test-${crypto.randomUUID()}`);
  buses.push(bus);
  const store = new BrowserStore({ storage: null, now: () => KITCHEN_NOW, bus });
  const listOrders = vi.spyOn(store, "listOrders");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <StoreContextProvider store={store} bus={bus}>
      {children}
    </StoreContextProvider>
  );
  const hook = renderHook(() => useKitchenOrders({ onArrive }), { wrapper });
  return { store, listOrders, ...hook };
}

describe("useKitchenOrders", () => {
  it("loads only active orders, with items and tables", async () => {
    const { result, listOrders } = setup();
    await waitFor(() => expect(result.current.data).not.toBeNull());
    const data = result.current.data!;
    expect(data.orders.map((o) => o.status).sort()).toEqual(["Cooking", "New", "Ready"]);
    expect(data.items).toHaveLength(25);
    expect(data.tables).toHaveLength(12);
    expect(result.current.error).toBe(false);
    expect(listOrders).toHaveBeenCalled();
    for (const call of listOrders.mock.calls) expect(call[0]).toEqual({ statuses: ["New", "Cooking", "Ready"] });
  });

  it("onArrive is not called on first load or after demo.reset", async () => {
    const onArrive = vi.fn();
    const { result, store, listOrders } = setup(onArrive);
    await waitFor(() => expect(result.current.data?.orders).toHaveLength(3));
    // Cancel the New order, so after the reset it is back on the board under an id the hook
    // last saw gone: only forgetting the known ids on reset keeps it from chiming.
    const newOrder = result.current.data!.orders.find((o) => o.status === "New")!;
    await store.updateOrderStatus(newOrder.id, "Cancelled");
    await waitFor(() => expect(result.current.data?.orders).toHaveLength(2));

    store.reset();
    await waitFor(() => expect(result.current.data?.orders).toHaveLength(3));
    expect(onArrive).not.toHaveBeenCalled();
    for (const call of listOrders.mock.calls) expect(call[0]).toEqual({ statuses: ["New", "Cooking", "Ready"] });
  });

  it("onArrive gets an order that newly reaches New", async () => {
    const onArrive = vi.fn();
    const { result, store, listOrders } = setup(onArrive);
    await waitFor(() => expect(result.current.data?.orders).toHaveLength(3));

    const table = (await store.listTables()).find((t) => t.status === "Available")!;
    const session = await store.openSession(table.id);
    const me = await store.joinSession(session.id, "Aina");
    await store.setCartLine(session.id, me.id, "item-teh-tarik", 1);
    const before = listOrders.mock.calls.length;
    const order = await store.createOrder(session.id);
    await waitFor(() => expect(listOrders.mock.calls.length).toBeGreaterThan(before));
    await listOrders.mock.results.at(-1)?.value;
    await new Promise((r) => setTimeout(r, 10));
    expect(onArrive).not.toHaveBeenCalled();
    expect(result.current.data?.orders).toHaveLength(3);

    await store.markOrderPaid(order.id);
    await waitFor(() => expect(onArrive).toHaveBeenCalledTimes(1));
    expect(onArrive).toHaveBeenCalledWith([expect.objectContaining({ id: order.id, status: "New" })]);

    await store.updateOrderStatus(order.id, "Cooking");
    await waitFor(() =>
      expect(result.current.data?.orders.find((o) => o.id === order.id)?.status).toBe("Cooking"),
    );
    expect(onArrive).toHaveBeenCalledTimes(1);
  });
  it("a failed load sets error and keeps the known ids", async () => {
    const onArrive = vi.fn();
    const { result, store, listOrders } = setup(onArrive);
    await waitFor(() => expect(result.current.data?.orders).toHaveLength(3));
    vi.spyOn(console, "error").mockImplementation(() => {});
    listOrders.mockRejectedValueOnce(new Error("offline"));
    const cooking = result.current.data!.orders.find((o) => o.status === "Cooking")!;
    await store.updateOrderStatus(cooking.id, "Ready");
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.data?.orders).toHaveLength(3);

    await result.current.refresh();
    await waitFor(() => expect(result.current.error).toBe(false));
    expect(onArrive).not.toHaveBeenCalled();
  });
});
