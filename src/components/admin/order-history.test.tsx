import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserStore } from "@/data/browser-store";
import { formatRM } from "@/domain/money";
import { placeOrder } from "@/test/admin-orders";
import { ADMIN_NOW, renderAdmin } from "@/test/render-admin";
import { OrderHistory } from "./order-history";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/history",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const now = () => new Date(ADMIN_NOW);
const LAST_7 = { since: "2026-12-02T16:00:00.000Z", until: "2026-12-09T16:00:00.000Z" };
const bodyRows = () => within(screen.getAllByRole("rowgroup")[1]).queryAllByRole("row");
const firstId = () => within(bodyRows()[0]).getByRole("link").textContent;

async function setup(before?: (store: BrowserStore) => Promise<void>) {
  const r = renderAdmin(<div />);
  await before?.(r.store);
  const page = vi.spyOn(r.store, "pageOrders");
  r.rerender(<OrderHistory now={now} />);
  await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0));
  return { ...r, page };
}

function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("OrderHistory", () => {
  it("defaults to the last 7 Malaysia days, newest first, 20 per page", async () => {
    const { store, page } = await setup();
    expect(page.mock.calls[0]).toEqual([LAST_7, { offset: 0, limit: 20 }]);
    expect(screen.getByLabelText("From")).toHaveValue("2026-12-03");
    expect(screen.getByLabelText("To")).toHaveValue("2026-12-09");
    expect(bodyRows()).toHaveLength(20);
    const expected = await store.pageOrders(LAST_7, { offset: 0, limit: 20 });
    expect(firstId()).toBe(expected.orders[0].id);
    expect(screen.getByText(`1–20 of ${expected.total}`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("next page continues without overlap", async () => {
    const { page } = await setup();
    const first = firstId();
    const firstPageIds = bodyRows().map((r) => within(r).getByRole("link").textContent);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(firstId()).not.toBe(first));
    expect(page).toHaveBeenLastCalledWith(LAST_7, { offset: 20, limit: 20 });
    expect(firstPageIds).not.toContain(firstId());
    expect(screen.getByText(/^21–40 of \d+$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeEnabled();
  });

  it("filters by status and date range", async () => {
    const { page } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(page).toHaveBeenLastCalledWith(LAST_7, { offset: 20, limit: 20 }));
    fill("Status", "Cancelled");
    fill("From", "2026-12-09");
    fill("To", "2026-12-09");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await waitFor(() =>
      expect(page).toHaveBeenLastCalledWith(
        { statuses: ["Cancelled"], since: "2026-12-08T16:00:00.000Z", until: "2026-12-09T16:00:00.000Z" },
        { offset: 0, limit: 20 },
      ),
    );
    expect(await screen.findByText("No orders match.")).toBeInTheDocument();
  });

  it("an end date before the start is refused inline", async () => {
    const { page } = await setup();
    const calls = page.mock.calls.length;
    fill("From", "2026-12-09");
    fill("To", "2026-12-01");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByLabelText("To")).toHaveAccessibleDescription("The end date must be on or after the start date.");
    expect(screen.getByLabelText("To")).toHaveAttribute("aria-invalid", "true");
    await new Promise((r) => setTimeout(r, 20));
    expect(page.mock.calls.length).toBe(calls);
  });

  it("a cancelled order that was paid is flagged", async () => {
    let total = 0;
    let id = "";
    await setup(async (store) => {
      const { order } = await placeOrder(store, { paid: true });
      await store.updateOrderStatus(order.id, "Cancelled");
      total = order.totalSen;
      id = order.id;
    });
    const row = await screen.findByRole("row", { name: new RegExp(`^${id}\\b`) });
    expect(within(row).getByText("Cancelled")).toBeInTheDocument();
    expect(within(row).getByText(`Refund needed · ${formatRM(total)}`)).toBeInTheDocument();
    const served = bodyRows().find((r) => within(r).queryByText("Served"))!;
    expect(within(served).queryByText(/Refund needed/)).not.toBeInTheDocument();
  });

  it("order id links to the invoice", async () => {
    await setup();
    const link = within(bodyRows()[0]).getByRole("link");
    expect(link).toHaveAttribute("href", `/admin/history/${link.textContent}`);
    // A 44px target, like every other control (the text alone is 18px tall).
    expect(link.className.split(/\s+/)).toContain("min-h-11");
  });
});
