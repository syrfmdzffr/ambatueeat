import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserStore } from "@/data/browser-store";
import { formatRM } from "@/domain/money";
import type { Order } from "@/domain/types";
import { LANG_STORAGE_KEY } from "@/i18n/use-lang";
import { placeOrder } from "@/test/admin-orders";
import { renderAdmin } from "@/test/render-admin";
import { Invoice } from "./invoice";

const nav = vi.hoisted(() => ({ pathname: "/admin/history/A-001", push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Renders the invoice for the order `pick` chooses (or creates) in the store. */
async function renderInvoice(pick: (store: BrowserStore) => Promise<Order>, opts: { withShell?: boolean } = {}) {
  const r = renderAdmin(<div />, opts);
  const order = await pick(r.store);
  nav.pathname = `/admin/history/${order.id}`;
  r.rerender(<Invoice orderId={order.id} />);
  await screen.findByRole("heading", { level: 1, name: new RegExp(`${order.id}$`) });
  return { ...r, order };
}

const total = (label: string) => screen.getByText(label).closest("div")!;
const servedWithPromo = async (store: BrowserStore) =>
  (await store.listOrders({ statuses: ["Served"] })).find((o) => o.promoId === "promo-raya10")!;

describe("Invoice", () => {
  it("shows lines, totals and the promo", async () => {
    const { store, order } = await renderInvoice(servedWithPromo);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`Invoice ${order.id}`);
    expect(screen.getByText("AmbatueEat")).toBeInTheDocument();
    const items = await store.listItems();
    const rows = within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row");
    expect(rows).toHaveLength(order.items.length);
    order.items.forEach((line, i) => {
      const item = items.find((x) => x.id === line.itemId)!;
      expect(rows[i]).toHaveTextContent(String(line.qty));
      expect(rows[i]).toHaveTextContent(item.nameEn);
      expect(rows[i]).toHaveTextContent(formatRM(line.unitPriceSen));
      expect(rows[i]).toHaveTextContent(formatRM(line.qty * line.unitPriceSen));
    });
    expect(total("Subtotal")).toHaveTextContent(formatRM(order.subtotalSen));
    expect(total("Service charge (5%)")).toHaveTextContent(formatRM(order.serviceSen));
    expect(total("Discount RAYA10 · 10%")).toHaveTextContent(formatRM(order.discountSen));
    expect(total("Total")).toHaveTextContent(formatRM(order.totalSen));
    expect(screen.getByText("Served")).toBeInTheDocument();
  });

  it("shows who paid each share", async () => {
    await renderInvoice(async (store) => (await placeOrder(store, { diners: ["Aina", "Nabil"], split: { pay: 2 } })).order);
    const payments = screen.getByRole("region", { name: "Payments" });
    const rows = within(payments).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Aina");
    expect(rows[1]).toHaveTextContent("Nabil");
    for (const row of rows) {
      expect(row).toHaveTextContent(/RM \d+\.\d\d/);
      expect(row).toHaveTextContent(/Paid\s*7:00\sPM/);
    }
    expect(screen.getByText("Added by Aina")).toBeInTheDocument();
    expect(screen.getByText("Added by Nabil")).toBeInTheDocument();
  });

  it("seed history without shares says paid in full", async () => {
    await renderInvoice(servedWithPromo);
    expect(within(screen.getByRole("region", { name: "Payments" })).getByText(/^Paid in full at \d{1,2}:\d\d\s[AP]M$/)).toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("a cancelled order with paid shares is flagged refund needed with the amount", async () => {
    let paidSen = 0;
    await renderInvoice(async (store) => {
      const { order, shares } = await placeOrder(store, { diners: ["Aina", "Nabil", "Siti"], split: { pay: 1 } });
      paidSen = shares[0].amountSen;
      return store.updateOrderStatus(order.id, "Cancelled");
    });
    expect(screen.getByRole("note")).toHaveTextContent(
      `Refund needed: ${formatRM(paidSen)} was paid before this order was cancelled.`,
    );
    const payments = screen.getByRole("region", { name: "Payments" });
    expect(within(payments).getAllByText("Paid")).toHaveLength(1);
    expect(within(payments).getAllByText("Unpaid")).toHaveLength(2);
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
  });

  it("BM shows Malay dish names and labels", async () => {
    localStorage.setItem(LANG_STORAGE_KEY, "bm");
    const r = renderAdmin(<div />);
    const order = await servedWithPromo(r.store);
    const items = await r.store.listItems();
    r.rerender(<Invoice orderId={order.id} />);
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(`Invois ${order.id}`);
    const first = items.find((x) => x.id === order.items[0].itemId)!;
    expect(within(screen.getAllByRole("rowgroup")[1]).getAllByRole("row")[0]).toHaveTextContent(first.nameBm);
    expect(screen.getByText("Subjumlah")).toBeInTheDocument();
    expect(screen.getByText("Caj perkhidmatan (5%)")).toBeInTheDocument();
  });

  it("unknown order shows not found", async () => {
    renderAdmin(<Invoice orderId="A-99999" />);
    expect(await screen.findByRole("heading", { name: "Order not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to order history" })).toHaveAttribute("href", "/admin/history");
  });

  it("Print invoice calls window.print", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    await renderInvoice(servedWithPromo);
    fireEvent.click(screen.getByRole("button", { name: "Print invoice" }));
    expect(print).toHaveBeenCalled();
  });

  it("the breadcrumb ends with the order id", async () => {
    const { order } = await renderInvoice(servedWithPromo, { withShell: true });
    const crumbs = screen.getByRole("navigation", { name: "Breadcrumb" });
    await waitFor(() => expect(within(crumbs).getByText(order.id)).toHaveAttribute("aria-current", "page"));
    expect(within(crumbs).getByRole("link", { name: "Order history" })).toHaveAttribute("href", "/admin/history");
  });
});
