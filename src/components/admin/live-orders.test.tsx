import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { placeOrder } from "@/test/admin-orders";
import { ADMIN_NOW, renderAdmin } from "@/test/render-admin";
import { LiveOrders } from "./live-orders";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/orders",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const now = () => new Date(ADMIN_NOW);
const region = (name: string) => screen.getByRole("region", { name });
const orderIn = (section: string, table: string) =>
  within(region(section)).getByRole("article", { name: new RegExp(`${table}$`) });

async function ready() {
  await screen.findByRole("article", { name: /Table 3$/ });
}

describe("LiveOrders", () => {
  it("lists only active orders grouped by status", async () => {
    const r = renderAdmin(<div />);
    const list = vi.spyOn(r.store, "listOrders");
    r.rerender(<LiveOrders now={now} />);
    await ready();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Waiting for payment", "New", "Cooking", "Ready"]);
    expect(orderIn("New", "Table 3")).toBeInTheDocument();
    expect(orderIn("Cooking", "Table 7")).toBeInTheDocument();
    expect(orderIn("Ready", "Table 10")).toBeInTheDocument();
    expect(screen.getAllByRole("article")).toHaveLength(3);
    expect(within(region("New")).getByText("1 order")).toBeInTheDocument();
    expect(within(region("Waiting for payment")).getByText("0 orders")).toBeInTheDocument();
    const t3 = orderIn("New", "Table 3");
    expect(t3).toHaveTextContent("2× Nasi Lemak Ayam, 2× Teh Tarik");
    await waitFor(() => expect(t3).toHaveTextContent("3:00"));
    expect(list).toHaveBeenCalled();
    for (const call of list.mock.calls) expect(call[0]).toEqual({ statuses: ["PendingPayment", "New", "Cooking", "Ready"] });
  });

  it("shows a pending order's payment progress", async () => {
    const r = renderAdmin(<div />);
    await placeOrder(r.store, { diners: ["Aina", "Nabil"], split: { pay: 1 } });
    r.rerender(<LiveOrders now={now} />);
    const pending = await within(await screen.findByRole("region", { name: "Waiting for payment" })).findByRole("article", {
      name: /Table 1$/,
    });
    expect(within(pending).getByText("1 of 2 paid")).toBeInTheDocument();
    expect(within(pending).getByRole("button", { name: "Cancel order" })).toBeInTheDocument();
    expect(within(pending).queryByRole("button", { name: "Start cooking" })).not.toBeInTheDocument();
  });

  it("advancing from live orders moves the order and the kitchen hears it", async () => {
    const { store, bus } = renderAdmin(<LiveOrders now={now} />);
    await ready();
    const heard = vi.fn();
    bus.subscribe(heard);
    fireEvent.click(within(orderIn("New", "Table 3")).getByRole("button", { name: "Start cooking" }));
    await waitFor(() => expect(orderIn("Cooking", "Table 3")).toBeInTheDocument());
    const order = (await store.listOrders({ statuses: ["Cooking"] })).find((o) => o.tableId === "table-3")!;
    expect(order.status).toBe("Cooking");
    expect(heard).toHaveBeenCalledWith(expect.objectContaining({ type: "order.changed" }));
    expect(within(region("New")).queryAllByRole("article")).toHaveLength(0);
  });

  it("cancel asks first", async () => {
    const { store } = renderAdmin(<LiveOrders now={now} />);
    await ready();
    fireEvent.click(within(orderIn("New", "Table 3")).getByRole("button", { name: "Cancel order" }));
    const dialog = screen.getByRole("dialog", { name: /^Cancel order A-\d+ for Table 3\?$/ });
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel order" }));
    await waitFor(() => expect(screen.queryByRole("article", { name: /Table 3$/ })).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect((await store.listOrders({ statuses: ["Cancelled"] })).some((o) => o.tableId === "table-3")).toBe(true);
  });

  it("a pending order's cancel dialog points at refunds", async () => {
    const r = renderAdmin(<div />);
    await placeOrder(r.store, { diners: ["Aina", "Nabil"], split: { pay: 1 } });
    r.rerender(<LiveOrders now={now} />);
    const pending = await screen.findByRole("article", { name: /Table 1$/ });
    fireEvent.click(within(pending).getByRole("button", { name: "Cancel order" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Diners may have paid part of the bill; check the invoice for refunds.");
  });

  it("PartTime sees no invoice links", async () => {
    renderAdmin(<LiveOrders now={now} />, { role: "PartTime" });
    await ready();
    expect(screen.queryByRole("link", { name: /Invoice/ })).not.toBeInTheDocument();
    expect(within(orderIn("New", "Table 3")).getByRole("button", { name: "Start cooking" })).toBeInTheDocument();
  });

  it("Owner gets an invoice link per order", async () => {
    const { store } = renderAdmin(<LiveOrders now={now} />);
    await ready();
    const order = (await store.listOrders({ statuses: ["New"] })).find((o) => o.tableId === "table-3")!;
    expect(within(orderIn("New", "Table 3")).getByRole("link", { name: `Invoice ${order.id}` })).toHaveAttribute(
      "href",
      `/admin/history/${order.id}`,
    );
  });

  it("refreshes when an order arrives from another screen", async () => {
    const { store } = renderAdmin(<LiveOrders now={now} />);
    await ready();
    await placeOrder(store, { tableId: "table-5", paid: true });
    expect(await within(region("New")).findByRole("article", { name: /Table 5$/ })).toBeInTheDocument();
  });
});
