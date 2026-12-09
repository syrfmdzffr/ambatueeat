import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrowserStore } from "@/data/browser-store";
import type { Order, Participant, TableSession } from "@/domain/types";
import { setLang } from "@/i18n/use-lang";
import { renderDiner } from "@/test/render-diner";
import { OrderScreen } from "./order-screen";

vi.mock("next/navigation", () => ({
  usePathname: () => "/t/x/order",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const NASI_LEMAK = "item-nasi-lemak-ayam"; // 10 min
const TEH_TARIK = "item-teh-tarik"; // 2 min
const SIAKAP = "item-siakap-tiga-rasa"; // 18 min
/** 7:42 PM in Malaysia. */
const PAID_AT = new Date("2026-12-09T11:42:00Z");

afterEach(() => {
  localStorage.clear();
});

type Ctx = { session: TableSession; me: Participant };

/** Puts `lines` in the cart and places the order; `pay` pays it through its by-item share. */
async function placeOrder(store: BrowserStore, { session, me }: Ctx, lines: [string, number][], pay: boolean) {
  for (const [itemId, qty] of lines) await store.setCartLine(session.id, me.id, itemId, qty);
  const order = await store.createOrder(session.id);
  if (!pay) return order;
  const [share] = await store.setBillShares(order.id, "byItem");
  return (await store.payBillShare(share.id)).order;
}

async function renderOrder(lines: [string, number][], opts: { pay?: boolean; now?: Date } = {}) {
  let order!: Order;
  const screenNow = opts.now ?? PAID_AT;
  const r = await renderDiner(<OrderScreen now={() => screenNow} />, {
    now: () => PAID_AT,
    before: async (store, ctx) => {
      order = await placeOrder(store, ctx, lines, opts.pay ?? true);
    },
  });
  const card = await screen.findByRole("article", { name: new RegExp(`#${order.id} `) });
  return { ...r, order, card };
}

function step(card: HTMLElement, label: string) {
  return within(within(card).getByRole("list", { name: /steps|langkah/i })).getByText(label).closest("li")!;
}

describe("OrderScreen", () => {
  it("shows noOrdersYet with no orders", async () => {
    await renderDiner(<OrderScreen />);
    expect(await screen.findByText("No orders yet.")).toBeInTheDocument();
  });

  it("paid order shows Paid and Received done-now with times", async () => {
    const { card, order, table } = await renderOrder([[NASI_LEMAK, 2]]);
    expect(order.status).toBe("New");
    expect(within(card).getByText(`Order #${order.id} · ${table.name}`)).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: "Received by kitchen" })).toBeInTheDocument();

    const paid = step(card, "Paid");
    expect(paid).not.toHaveAttribute("aria-current");
    expect(paid).toHaveTextContent("7:42 PM");
    expect(paid).toHaveAttribute("data-state", "done");
    const received = step(card, "Received by kitchen");
    expect(received).toHaveAttribute("aria-current", "step");
    expect(received).toHaveTextContent("7:42 PM");
    for (const label of ["Cooking", "Ready", "Served"]) {
      expect(step(card, label)).toHaveAttribute("data-state", "next");
      expect(step(card, label)).not.toHaveAttribute("aria-current");
    }
    expect(within(card).getByText("2× Nasi Lemak Ayam")).toBeInTheDocument();
  });

  it("kitchen moving the order updates the tracker live", async () => {
    const { card, order, store } = await renderOrder([[NASI_LEMAK, 1]]);
    await act(async () => {
      await store.updateOrderStatus(order.id, "Cooking");
    });
    await vi.waitFor(() => expect(step(card, "Cooking")).toHaveAttribute("aria-current", "step"));
    expect(step(card, "Received by kitchen")).toHaveAttribute("data-state", "done");
    expect(within(card).getByRole("heading", { name: "Cooking" })).toBeInTheDocument();

    await act(async () => {
      await store.updateOrderStatus(order.id, "Ready");
    });
    await vi.waitFor(() => expect(step(card, "Ready")).toHaveAttribute("aria-current", "step"));
    // Ready: no estimate any more.
    expect(within(card).queryByText(/Ready around/)).not.toBeInTheDocument();
  });

  it("shows the estimated ready time from the slowest dish", async () => {
    const { card } = await renderOrder([
      [NASI_LEMAK, 1],
      [SIAKAP, 1],
      [TEH_TARIK, 2],
    ]);
    // 7:42 PM + 18 min for the sea bass.
    expect(within(card).getByText("Ready around 8:00 PM")).toBeInTheDocument();
    expect(within(card).getByText("1× Three-Flavour Sea Bass")).toBeInTheDocument();
    expect(within(card).getByText("2× Teh Tarik")).toBeInTheDocument();
  });

  it("says Soon once the estimate has passed while New or Cooking", async () => {
    // 7:42 PM + 10 min = 7:52 PM; it is now 8:10 PM.
    const late = new Date(PAID_AT.getTime() + 28 * 60_000);
    const { card, store, order } = await renderOrder([[NASI_LEMAK, 1]], { now: late });
    expect(within(card).getByText("Soon")).toBeInTheDocument();
    expect(within(card).queryByText(/Ready around/)).not.toBeInTheDocument();
    await act(async () => {
      await store.updateOrderStatus(order.id, "Cooking");
    });
    await vi.waitFor(() => expect(step(card, "Cooking")).toHaveAttribute("aria-current", "step"));
    // Cooking started at the store's clock (7:42 PM): still past the estimate.
    expect(within(card).getByText("Soon")).toBeInTheDocument();
    act(() => setLang("bm"));
    expect(within(card).getByText("Sebentar lagi")).toBeInTheDocument();
    act(() => setLang("en"));
  });

  it("merges lines of the same dish from different diners", async () => {
    let order!: Order;
    await renderDiner(<OrderScreen now={() => PAID_AT} />, {
      now: () => PAID_AT,
      others: ["Nabil"],
      before: async (store, { session, me, others }) => {
        await store.setCartLine(session.id, me.id, NASI_LEMAK, 1);
        await store.setCartLine(session.id, others[0].id, NASI_LEMAK, 2);
        await store.setCartLine(session.id, others[0].id, TEH_TARIK, 1);
        order = await store.createOrder(session.id);
      },
    });
    const card = await screen.findByRole("article", { name: new RegExp(`#${order.id} `) });
    expect(order.items).toHaveLength(3);
    expect(within(card).getByText("3× Nasi Lemak Ayam")).toBeInTheDocument();
    expect(within(card).getByText("1× Teh Tarik")).toBeInTheDocument();
    expect(within(card).queryByText(/^[12]× Nasi Lemak Ayam$/)).not.toBeInTheDocument();
  });

  it("pending order links to the bill", async () => {
    const { card, table } = await renderOrder([[NASI_LEMAK, 1]], { pay: false });
    expect(within(card).queryByRole("list", { name: /steps/i })).not.toBeInTheDocument();
    expect(within(card).getByText("Waiting for payment")).toBeInTheDocument();
    expect(within(card).getByRole("link", { name: "Go to the bill" })).toHaveAttribute("href", `/t/${table.qrToken}/bill`);
  });

  it("cancelled order says so", async () => {
    let cancelled!: Order;
    let pending!: Order;
    await renderDiner(<OrderScreen now={() => PAID_AT} />, {
      now: () => PAID_AT,
      before: async (store, ctx) => {
        cancelled = await placeOrder(store, ctx, [[NASI_LEMAK, 1]], false);
        // A second, still-open order keeps the session open after the cancel.
        pending = await placeOrder(store, ctx, [[TEH_TARIK, 1]], false);
        await store.updateOrderStatus(cancelled.id, "Cancelled");
      },
    });
    const card = await screen.findByRole("article", { name: new RegExp(`Order #${cancelled.id}`) });
    expect(within(card).getByText("This order was cancelled.")).toBeInTheDocument();
    expect(within(card).queryByText(/Ready around/)).not.toBeInTheDocument();
    // Newest first.
    const cards = screen.getAllByRole("article");
    expect(cards[0]).toHaveAccessibleName(new RegExp(`#${pending.id} `));
    expect(cards[1]).toBe(card);
  });

  it("BM labels", async () => {
    setLang("bm");
    const { card, store, order } = await renderOrder([[NASI_LEMAK, 1]]);
    expect(within(card).getByText(`Pesanan #${order.id} · Meja ${order.tableId.replace("table-", "")}`)).toBeInTheDocument();
    expect(step(card, "Sudah dibayar")).toHaveAttribute("data-state", "done");
    expect(within(card).getByText("Siap sekitar 7:52 PTG")).toBeInTheDocument();
    await act(async () => {
      await store.updateOrderStatus(order.id, "Cooking");
    });
    await vi.waitFor(() => expect(step(card, "Sedang dimasak")).toHaveAttribute("aria-current", "step"));
  });
});
