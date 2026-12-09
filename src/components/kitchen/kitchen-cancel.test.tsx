import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserStore } from "@/data/browser-store";
import { renderKitchen } from "@/test/render-kitchen";

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

const ticket = (name: string) => screen.getByRole("article", { name });
const region = (name: string) => screen.getByRole("region", { name });

async function table3Order(store: BrowserStore) {
  const orders = await store.listOrders({ statuses: ["New", "Cooking", "Ready"] });
  return orders.find((o) => o.tableId === "table-3")!;
}

async function openCancel() {
  const r = await renderKitchen();
  const order = await table3Order(r.store);
  const update = vi.spyOn(r.store, "updateOrderStatus");
  fireEvent.click(within(ticket("Table 3")).getByRole("button", { name: "Cancel order" }));
  const dialog = screen.getByRole("dialog", { name: `Cancel order ${order.id} for Table 3?` });
  return { ...r, order, update, dialog };
}

describe("cancelling a New order", () => {
  it("Cancel is offered on New tickets only", async () => {
    await renderKitchen();
    expect(within(ticket("Table 3")).getByRole("button", { name: "Cancel order" })).toBeInTheDocument();
    expect(within(ticket("Table 7")).queryByRole("button", { name: "Cancel order" })).toBeNull();
    expect(within(ticket("Table 10")).queryByRole("button", { name: "Cancel order" })).toBeNull();
  });

  it("Cancel asks first; Keep order leaves it New", async () => {
    const { store, order, update, dialog } = await openCancel();
    expect(dialog).toHaveTextContent("The diner has already paid");
    const keep = within(dialog).getByRole("button", { name: "Keep order" });
    expect(keep).toHaveFocus();
    fireEvent.click(keep);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await store.getOrder(order.id))!.status).toBe("New");
    expect(update).not.toHaveBeenCalled();
  });

  it("Escape keeps the order", async () => {
    const { store, order, update, dialog } = await openCancel();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await store.getOrder(order.id))!.status).toBe("New");
    expect(update).not.toHaveBeenCalled();
  });

  it("Yes, cancel order cancels and frees the table", async () => {
    const { store, order, dialog } = await openCancel();
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel order" }));
    await waitFor(() => expect(screen.queryByRole("article", { name: "Table 3" })).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();
    const after = (await store.getOrder(order.id))!;
    expect(after.status).toBe("Cancelled");
    expect(after.cancelledAt).not.toBeNull();
    expect((await store.listTables()).find((t) => t.id === "table-3")!.status).toBe("Available");
  });

  it("cancelling an order another screen already started refreshes quietly", async () => {
    const { store, bus, order, dialog } = await openCancel();
    const publish = vi.spyOn(bus, "publish").mockImplementation(() => {});
    await store.updateOrderStatus(order.id, "Cooking");
    publish.mockRestore();
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel order" }));
    await waitFor(() => expect(within(region("Cooking")).getByRole("article", { name: "Table 3" })).toBeInTheDocument());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((await store.getOrder(order.id))!.status).toBe("Cooking");
  });
});
