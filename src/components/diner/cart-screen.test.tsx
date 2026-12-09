import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSeed } from "@/data/seed";
import { calcTotals } from "@/domain/pricing";
import { suggestPairs } from "@/domain/insights";
import { formatRM } from "@/domain/money";
import { renderDiner } from "@/test/render-diner";
import { CartScreen } from "./cart-screen";
import { PairHint } from "./pair-hint";

const nav = vi.hoisted(() => ({ pathname: "/t/x/cart", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const NASI_LEMAK = "item-nasi-lemak-ayam";
const TEH_TARIK = "item-teh-tarik";

afterEach(() => {
  localStorage.clear();
  nav.push.mockReset();
});

function row(name: RegExp) {
  return screen.getByRole("row", { name });
}

/** Me (Aina) with lines set before the shell loads; Nabil joins first unless `others` says otherwise. */
async function renderCart(
  lines: { who: "me" | "Nabil"; itemId: string; qty: number; remarks?: string }[],
  opts: { others?: string[]; othersFirst?: boolean } = {},
) {
  const r = await renderDiner(<CartScreen />, {
    others: opts.others ?? ["Nabil"],
    othersFirst: opts.othersFirst,
    before: async (store, { session, me, others }) => {
      const ids = { me: me.id, Nabil: others.find((p) => p.displayName === "Nabil")?.id };
      for (const l of lines) await store.setCartLine(session.id, ids[l.who]!, l.itemId, l.qty, l.remarks);
    },
  });
  await screen.findByRole("heading", { level: 1 });
  return r;
}

describe("CartScreen", () => {
  it("groups lines by who added them, You first", async () => {
    await renderCart(
      [
        { who: "Nabil", itemId: TEH_TARIK, qty: 1, remarks: "less sugar" },
        { who: "me", itemId: NASI_LEMAK, qty: 2 },
      ],
      { othersFirst: true },
    );
    const groups = screen.getAllByRole("region");
    expect(groups.map((g) => within(g).getByRole("heading", { level: 2 }).textContent)).toEqual(["You", "Nabil"]);
    const mine = within(screen.getByRole("region", { name: "You" }));
    expect(mine.getByRole("group", { name: "Quantity of Nasi Lemak Ayam" })).toHaveTextContent("2");
    expect(mine.getByRole("textbox", { name: "Remarks for Nasi Lemak Ayam" })).toHaveAttribute("maxLength", "200");
    const nabil = within(screen.getByRole("region", { name: "Nabil" }));
    expect(nabil.getByText("Teh Tarik")).toBeInTheDocument();
    expect(nabil.getByText("less sugar")).toBeInTheDocument();
    expect(nabil.queryByRole("group", { name: /Quantity/ })).not.toBeInTheDocument();
    expect(nabil.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("shows the empty state with no lines", async () => {
    await renderCart([]);
    expect(screen.getByText("The cart is empty. Add dishes from the menu.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Place order/ })).toBeDisabled();
  });

  it("remarks save on blur", async () => {
    const { store, session } = await renderCart([{ who: "me", itemId: NASI_LEMAK, qty: 2 }]);
    const input = screen.getByRole("textbox", { name: "Remarks for Nasi Lemak Ayam" });
    fireEvent.change(input, { target: { value: "kurang pedas" } });
    fireEvent.blur(input);
    await waitFor(async () => {
      const line = (await store.getSession(session.id)).lines.find((l) => l.itemId === NASI_LEMAK)!;
      expect(line.remarks).toBe("kurang pedas");
      expect(line.qty).toBe(2);
    });
  });

  it("RAYA10 lowercase applies 10% and totals match calcTotals", async () => {
    await renderCart([{ who: "me", itemId: NASI_LEMAK, qty: 3 }]);
    fireEvent.change(screen.getByRole("textbox", { name: "Voucher code" }), { target: { value: "raya10" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByText("RAYA10 applied: 10% off")).toBeInTheDocument();
    const expected = calcTotals([{ qty: 3, unitPriceSen: 1290 }], 10);
    expect(expected).toEqual({ subtotalSen: 3870, serviceSen: 194, discountSen: 387, totalSen: 3677 });
    expect(row(/^Subtotal/)).toHaveTextContent("RM 38.70");
    expect(row(/^Service charge/)).toHaveTextContent("RM 1.94");
    expect(row(/^Discount/)).toHaveTextContent("RAYA10");
    expect(row(/^Discount/)).toHaveTextContent("RM 3.87");
    expect(row(/^Total/)).toHaveTextContent("RM 36.77");
    expect(screen.getByRole("button", { name: `Place order · ${formatRM(expected.totalSen)}` })).toBeEnabled();
  });

  it("MERDEKA20 shows the invalid-voucher message", async () => {
    await renderCart([{ who: "me", itemId: NASI_LEMAK, qty: 3 }]);
    const input = screen.getByRole("textbox", { name: "Voucher code" });
    fireEvent.change(input, { target: { value: "MERDEKA20" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const msg = await screen.findByText("This voucher is not valid or has expired.");
    expect(input).toHaveAttribute("aria-describedby", msg.id);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("row", { name: /^Discount/ })).not.toBeInTheDocument();
    expect(row(/^Total/)).toHaveTextContent("RM 40.64");
  });

  it("suggests Teh Tarik for Nasi Lemak", async () => {
    const { store, session, me } = await renderCart([{ who: "me", itemId: NASI_LEMAK, qty: 1 }]);
    const hint = (await screen.findByText("Often ordered with")).parentElement!;
    expect(within(hint).getByText(/Teh Tarik/)).toBeInTheDocument();
    fireEvent.click(within(hint).getByRole("button", { name: "Add Teh Tarik" }));
    await waitFor(async () => {
      const line = (await store.getSession(session.id)).lines.find(
        (l) => l.itemId === TEH_TARIK && l.participantId === me.id,
      );
      expect(line?.qty).toBe(1);
    });
    const mine = within(screen.getByRole("region", { name: "You" }));
    expect(await mine.findByRole("group", { name: "Quantity of Teh Tarik" })).toHaveTextContent("1");
  });

  it("no hint when everything suggested is already in the cart", async () => {
    const { store } = await renderCart([
      { who: "me", itemId: NASI_LEMAK, qty: 1 },
      { who: "me", itemId: TEH_TARIK, qty: 1 },
    ]);
    const expected = suggestPairs(await store.getPairings(), [NASI_LEMAK, TEH_TARIK], await store.listItems(), 2);
    if (expected.length === 0) {
      // Give the pairs load time to settle before asserting the absence.
      await act(async () => {
        await store.getPairings();
      });
      expect(screen.queryByText("Often ordered with")).toBeNull();
    } else {
      const hint = (await screen.findByText("Often ordered with")).parentElement!;
      expect(within(hint).queryByRole("button", { name: "Add Teh Tarik" })).toBeNull();
      expect(within(hint).queryByRole("button", { name: "Add Nasi Lemak Ayam" })).toBeNull();
      for (const item of expected) {
        expect(within(hint).getByRole("button", { name: `Add ${item.nameEn}` })).toBeInTheDocument();
      }
    }
  });

  it("PairHint with one item renders it with an Add button", () => {
    const onAdd = vi.fn();
    const teh = buildSeed(new Date()).items.find((i) => i.id === TEH_TARIK)!;
    const { container } = render(<PairHint suggestions={[]} lang="en" onAdd={onAdd} />);
    expect(container).toBeEmptyDOMElement();
    render(<PairHint suggestions={[teh]} lang="en" onAdd={onAdd} />);
    expect(screen.getByText("Often ordered with")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add Teh Tarik" }));
    expect(onAdd).toHaveBeenCalledWith(TEH_TARIK);
  });

  it("place order creates a byItem split and goes to the bill", async () => {
    const { store, session, table, me, others } = await renderCart([
      { who: "me", itemId: NASI_LEMAK, qty: 1 },
      { who: "Nabil", itemId: TEH_TARIK, qty: 2 },
    ]);
    fireEvent.click(screen.getByRole("button", { name: /Place order/ }));
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/t/${table.qrToken}/bill`));
    const [order] = await store.listOrders({ sessionId: session.id });
    expect(order.status).toBe("PendingPayment");
    const shares = await store.listBillShares(order.id);
    expect(shares.every((s) => s.method === "byItem")).toBe(true);
    const byWho = new Map(shares.map((s) => [s.participantId, s.amountSen]));
    expect(byWho.get(me.id)).toBeGreaterThan(0);
    expect(byWho.get(others[0].id)).toBeGreaterThan(0);
    expect(shares.reduce((n, s) => n + s.amountSen, 0)).toBe(order.totalSen);
  });

  it("place order passes the applied voucher", async () => {
    const { store, session } = await renderCart([{ who: "me", itemId: NASI_LEMAK, qty: 3 }]);
    fireEvent.change(screen.getByRole("textbox", { name: "Voucher code" }), { target: { value: "raya10" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText("RAYA10 applied: 10% off");
    fireEvent.click(screen.getByRole("button", { name: /Place order/ }));
    await waitFor(() => expect(nav.push).toHaveBeenCalled());
    const [order] = await store.listOrders({ sessionId: session.id });
    expect(order.totalSen).toBe(3677);
  });

  it("EMPTY_CART after another diner checked out goes to the bill", async () => {
    const { store, session, table } = await renderCart([{ who: "me", itemId: NASI_LEMAK, qty: 1 }]);
    // Nabil's phone places the table's order a moment before this one does.
    const create = store.createOrder.bind(store);
    vi.spyOn(store, "createOrder").mockImplementationOnce(async (sessionId, code) => {
      await create(sessionId);
      return create(sessionId, code);
    });
    fireEvent.click(screen.getByRole("button", { name: /Place order/ }));
    // The bill screen shows the notice (the cart unmounts when the route changes).
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith(`/t/${table.qrToken}/bill?notice=taken`));
    expect(await store.listOrders({ sessionId: session.id })).toHaveLength(1);
  });

  it("ITEM_UNAVAILABLE names the sold-out dish", async () => {
    const { store, session } = await renderCart([
      { who: "me", itemId: TEH_TARIK, qty: 1 },
      { who: "me", itemId: NASI_LEMAK, qty: 1 },
    ]);
    await store.setItemAvailable(NASI_LEMAK, false);
    fireEvent.click(screen.getByRole("button", { name: /Place order/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nasi Lemak Ayam just sold out");
    expect(nav.push).not.toHaveBeenCalled();
    expect(await store.listOrders({ sessionId: session.id })).toHaveLength(0);
    // After the refresh the line says so and Place order waits for it to go.
    const mine = within(screen.getByRole("region", { name: "You" }));
    expect(await mine.findByText("Sold out")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Place order/ })).toBeDisabled();
  });

  it("PROMO_INVALID at checkout clears the voucher", async () => {
    const { store } = await renderCart([{ who: "me", itemId: NASI_LEMAK, qty: 1 }]);
    fireEvent.change(screen.getByRole("textbox", { name: "Voucher code" }), { target: { value: "RAYA10" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    await screen.findByText("RAYA10 applied: 10% off");
    vi.spyOn(store, "createOrder").mockRejectedValueOnce(
      new (await import("@/data/store")).StoreError("PROMO_INVALID"),
    );
    fireEvent.click(screen.getByRole("button", { name: /Place order/ }));
    expect(await screen.findByText("This voucher is not valid or has expired.")).toBeInTheDocument();
    expect(screen.queryByText("RAYA10 applied: 10% off")).not.toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /^Discount/ })).not.toBeInTheDocument();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("double tap places one order", async () => {
    const { store, session } = await renderCart([{ who: "me", itemId: NASI_LEMAK, qty: 1 }]);
    const button = screen.getByRole("button", { name: /Place order/ });
    await act(async () => {
      button.click();
      button.click();
    });
    await waitFor(() => expect(nav.push).toHaveBeenCalled());
    expect(await store.listOrders({ sessionId: session.id })).toHaveLength(1);
  });
});
