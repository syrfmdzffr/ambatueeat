import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserStore } from "@/data/browser-store";
import { formatMinSec, kitchenStats } from "@/domain/insights";
import { tableLabel } from "@/i18n/dict";
import { KitchenHeader } from "./kitchen-header";
import { KITCHEN_NOW, placePaidOrder, renderKitchen } from "@/test/render-kitchen";

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const region = (name: string) => screen.getByRole("region", { name });
const ticket = (name: string) => screen.getByRole("article", { name });
const articleNames = (r: HTMLElement) =>
  within(r)
    .queryAllByRole("article")
    .map((a) => a.querySelector("h3")?.textContent);

async function liveOrder(store: BrowserStore, tableId: string) {
  const orders = await store.listOrders({ statuses: ["New", "Cooking", "Ready"] });
  return orders.find((o) => o.tableId === tableId)!;
}

async function tableNameOf(store: BrowserStore, tableId: string) {
  const table = (await store.listTables()).find((t) => t.id === tableId)!;
  return tableLabel(table, "en");
}

describe("KitchenBoard", () => {
  it("shows the seeded orders in three columns with counts", async () => {
    await renderKitchen();
    expect(articleNames(region("New"))).toEqual(["Table 3"]);
    expect(articleNames(region("Cooking"))).toEqual(["Table 7"]);
    expect(articleNames(region("Ready to serve"))).toEqual(["Table 10"]);
    for (const name of ["New", "Cooking", "Ready to serve"]) {
      expect(within(region(name)).getByRole("heading", { level: 2 })).toHaveTextContent("1 order");
    }
    expect(screen.getByText("3 active")).toBeInTheDocument();
  });

  it("ticket shows id, paid time, merged lines and remarks", async () => {
    const { store } = await renderKitchen();
    const order = await liveOrder(store, "table-3");
    const t3 = within(ticket("Table 3"));
    expect(t3.getByText(`#${order.id} · Paid 6:58 PM`)).toBeInTheDocument();
    expect(t3.getByText("2× Nasi Lemak Ayam")).toBeInTheDocument();
    expect(t3.getByText("2× Teh Tarik")).toBeInTheDocument();
    expect(t3.getByText("Nasi Lemak Ayam: 1× Kurang pedas")).toBeInTheDocument();
    expect(t3.getByText("Teh Tarik: 2× Kurang manis")).toBeInTheDocument();
  });

  it("BM shows Malay dish names and labels", async () => {
    await renderKitchen();
    fireEvent.click(screen.getByRole("button", { name: "BM" }));
    expect(within(ticket("Meja 7")).getByText("1× Tom Yum Daging")).toBeInTheDocument();
    expect(region("Sedang dimasak")).toBeInTheDocument();
    expect(within(ticket("Meja 3")).getByRole("button", { name: "Mula masak" })).toBeInTheDocument();
  });

  it("timer ticks every second and turns red past the target", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const { clock } = await renderKitchen();
    const t7 = ticket("Table 7");
    expect(within(t7).getByText("10:00 since paid")).toBeInTheDocument();
    expect(within(t7).getByText("Near the 12 min target")).toBeInTheDocument();
    expect(t7).toHaveAttribute("data-tone", "warn");

    clock.now = new Date(KITCHEN_NOW.getTime() + 121_000);
    act(() => vi.advanceTimersByTime(1000));
    expect(within(t7).getByText("12:01 since paid")).toBeInTheDocument();
    expect(within(t7).getByText("Over the 12 min target")).toBeInTheDocument();
    expect(t7).toHaveAttribute("data-tone", "late");
  });

  it("Ready ticket shows cooked-in time and the wait", async () => {
    await renderKitchen();
    const t10 = within(ticket("Table 10"));
    expect(t10.getByText(/Cooked in 11:00/)).toBeInTheDocument();
    expect(t10.getByText("Waiting 4:00")).toBeInTheDocument();
  });

  it("the timer pill is announced as text, not an aria-label on a span", async () => {
    await renderKitchen();
    const t7 = ticket("Table 7");
    // aria-label is not allowed on a generic element, so screen readers may skip it.
    expect(t7.querySelector("span[aria-label]")).toBeNull();
    const visible = within(t7).getByText("10:00");
    expect(visible).toHaveAttribute("aria-hidden", "true");
  });

  it("a Ready ticket cooked past its target says so, not only in red", async () => {
    const clock = { now: new Date(KITCHEN_NOW) };
    await renderKitchen({
      clock,
      async before(store) {
        const order = await placePaidOrder(store); // Teh Tarik: 3 min target
        clock.now = new Date(KITCHEN_NOW.getTime() + 5 * 60_000);
        await store.updateOrderStatus(order.id, "Cooking");
        await store.updateOrderStatus(order.id, "Ready");
      },
    });
    const ready = region("Ready to serve");
    const late = within(ready)
      .getAllByRole("article")
      .find((a) => a.getAttribute("data-tone") === "late");
    expect(late).toBeDefined();
    expect(within(late!).getByText("Over the 3 min target")).toBeInTheDocument();
  });

  it("oldest first within a column", async () => {
    const { store, clock } = await renderKitchen();
    const first = await placePaidOrder(store);
    clock.now = new Date(clock.now.getTime() + 60_000);
    const second = await placePaidOrder(store);
    const names = [await tableNameOf(store, first.tableId), await tableNameOf(store, second.tableId)];
    await waitFor(() => expect(articleNames(region("New"))).toEqual(["Table 3", ...names]));
  });

  it("Start cooking moves the order to Cooking", async () => {
    const { store } = await renderKitchen();
    const order = await liveOrder(store, "table-3");
    fireEvent.click(within(ticket("Table 3")).getByRole("button", { name: "Start cooking" }));
    await waitFor(() => expect(articleNames(region("Cooking"))).toContain("Table 3"));
    expect((await store.getOrder(order.id))!.status).toBe("Cooking");
    expect(within(ticket("Table 3")).getByRole("button", { name: "Mark ready" })).toBeInTheDocument();
  });

  it("a keyboard move keeps focus on the ticket's new button", async () => {
    await renderKitchen();
    const start = within(ticket("Table 3")).getByRole("button", { name: "Start cooking" });
    start.focus();
    // A click from Enter or Space has detail 0.
    fireEvent.click(start, { detail: 0 });
    await waitFor(() => expect(articleNames(region("Cooking"))).toContain("Table 3"));
    await waitFor(() =>
      expect(within(ticket("Table 3")).getByRole("button", { name: "Mark ready" })).toHaveFocus(),
    );
  });

  it("a pointer tap does not move focus to the moved ticket", async () => {
    await renderKitchen();
    const start = within(ticket("Table 3")).getByRole("button", { name: "Start cooking" });
    fireEvent.click(start, { detail: 1 });
    await waitFor(() => expect(articleNames(region("Cooking"))).toContain("Table 3"));
    expect(within(ticket("Table 3")).getByRole("button", { name: "Mark ready" })).not.toHaveFocus();
  });

  it("double tap moves the order one step only", async () => {
    const { store } = await renderKitchen();
    const order = await liveOrder(store, "table-3");
    const update = vi.spyOn(store, "updateOrderStatus");
    const button = within(ticket("Table 3")).getByRole("button", { name: "Start cooking" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    await waitFor(() => expect(articleNames(region("Cooking"))).toContain("Table 3"));
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith(order.id, "Cooking");
    expect((await store.getOrder(order.id))!.status).toBe("Cooking");
  });

  it("a move made on another screen refreshes quietly", async () => {
    const { store, bus } = await renderKitchen();
    const order = await liveOrder(store, "table-3");
    const publish = vi.spyOn(bus, "publish").mockImplementation(() => {});
    await store.updateOrderStatus(order.id, "Cooking");
    publish.mockRestore();
    fireEvent.click(within(ticket("Table 3")).getByRole("button", { name: "Start cooking" }));
    await waitFor(() => expect(articleNames(region("Cooking"))).toContain("Table 3"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Served removes the ticket and frees the table", async () => {
    const { store } = await renderKitchen();
    fireEvent.click(within(ticket("Table 10")).getByRole("button", { name: "Served" }));
    await waitFor(() => expect(screen.queryByRole("article", { name: "Table 10" })).toBeNull());
    const t10 = (await store.listTables()).find((t) => t.id === "table-10")!;
    expect(t10.status).toBe("Available");
    expect(within(region("Ready to serve")).getByRole("heading", { level: 2 })).toHaveTextContent("0 orders");
  });

  it("Today hides orders paid before Malaysia midnight; All shows them", async () => {
    const clock = { now: new Date(KITCHEN_NOW) };
    let lateName = "";
    await renderKitchen({
      clock,
      async before(store) {
        clock.now = new Date("2026-12-08T15:30:00Z"); // 11:30 PM on 8 Dec in Kuala Lumpur
        const order = await placePaidOrder(store);
        lateName = await tableNameOf(store, order.tableId);
        clock.now = new Date(KITCHEN_NOW);
      },
    });
    expect(screen.getByRole("button", { name: "Today" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("article", { name: lateName })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    expect(articleNames(region("New"))).toEqual([lateName, "Table 3"]);
  });

  it("loads only active orders", async () => {
    let calls: unknown[][] = [];
    const { store } = await renderKitchen({
      async before(s) {
        calls = vi.spyOn(s, "listOrders").mock.calls;
      },
    });
    await placePaidOrder(store);
    await waitFor(() => expect(articleNames(region("New"))).toHaveLength(2));
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) expect(call[0]).toEqual({ statuses: ["New", "Cooking", "Ready"] });
  });

  it("tickets never shrink in a full column; the column scrolls instead", async () => {
    await renderKitchen();
    // A flex column squeezes overflow-hidden children to nothing, cutting off dishes and buttons.
    for (const a of screen.getAllByRole("article")) {
      expect(a).toHaveClass("shrink-0");
      // Holds the ticket's sr-only (absolute) text inside the scrolling column, not the page.
      expect(a).toHaveClass("relative");
    }
    // The same for each column's sr-only count when the stacked (phone) board scrolls.
    for (const r of screen.getAllByRole("region")) expect(r).toHaveClass("relative");
  });

  it("action buttons are at least 52px and tickets are articles", async () => {
    await renderKitchen();
    for (const name of ["Start cooking", "Mark ready", "Served"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("min-h-13");
    }
    for (const r of screen.getAllByRole("region")) {
      expect(within(r).getAllByRole("heading", { level: 2 })).toHaveLength(1);
      expect(within(r).getAllByRole("article")).toHaveLength(1);
    }
  });

  it("every header control draws a yellow focus ring, so it shows on the black header", async () => {
    await renderKitchen();
    const header = screen.getByRole("banner");
    for (const button of within(header).getAllByRole("button")) {
      // The shared ink ring disappears on black; LangToggle's buttons get it from the wrapper.
      const ring =
        button.classList.contains("focus-visible:outline-brand") ||
        button.closest(".\\[\\&_button\\:focus-visible\\]\\:outline-brand") !== null;
      expect(ring, button.textContent ?? "").toBe(true);
    }
  });
  it("header shows average prep today", async () => {
    const { store } = await renderKitchen();
    const stats = kitchenStats(await store.listOrders(), KITCHEN_NOW);
    expect(stats.avgPrepSecToday).not.toBeNull();
    const header = screen.getByRole("banner");
    const expected = `Avg prep today: ${formatMinSec(stats.avgPrepSecToday!)}`;
    expect(await within(header).findByText(expected)).toBeInTheDocument();
    expect(expected).toMatch(/Avg prep today: \d+m \d{1,2}s/);
  });

  it("updates when an order becomes ready", async () => {
    const { clock } = await renderKitchen();
    const header = screen.getByRole("banner");
    const before = (await within(header).findByText(/Avg prep today: \d+m \d{1,2}s/)).textContent;
    fireEvent.click(within(ticket("Table 3")).getByRole("button", { name: "Start cooking" }));
    await waitFor(() => expect(articleNames(region("Cooking"))).toContain("Table 3"));
    clock.now = new Date(KITCHEN_NOW.getTime() + 4 * 60_000);
    fireEvent.click(within(ticket("Table 3")).getByRole("button", { name: "Mark ready" }));
    await waitFor(() => expect(articleNames(region("Ready to serve"))).toContain("Table 3"));
    await waitFor(() =>
      expect(within(header).getByText(/Avg prep today: \d+m \d{1,2}s/).textContent).not.toBe(before),
    );
  });

  it("shows a dash with no ready orders today", () => {
    render(
      <KitchenHeader
        lang="en"
        active={0}
        filter="today"
        onFilter={() => {}}
        soundOn={false}
        onToggleSound={() => {}}
        soundBlocked={false}
        onUnblockSound={() => {}}
        avgPrepTodaySec={null}
      />,
    );
    expect(screen.getByText("Avg prep today: —")).toBeInTheDocument();
  });
});
