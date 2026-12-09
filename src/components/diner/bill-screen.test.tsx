import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreError } from "@/data/store";
import { formatRM } from "@/domain/money";
import type { Order } from "@/domain/types";
import { renderDiner } from "@/test/render-diner";
import { BillScreen } from "./bill-screen";

const nav = vi.hoisted(() => ({ pathname: "/t/x/bill", search: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const NASI_LEMAK = "item-nasi-lemak-ayam";
const TEH_TARIK = "item-teh-tarik";
const instant = () => Promise.resolve();

afterEach(() => {
  localStorage.clear();
  nav.search = "";
});

/** Me (Aina) with Nasi Lemak, Nabil with 2 Teh Tarik, ordered and split by item (unless `split` is false). */
async function renderBill(
  opts: { split?: boolean; othersFirst?: boolean; search?: (shares: { me: string; nabil: string }) => string } = {},
) {
  let order!: Order;
  const ids = { me: "", nabil: "" };
  const r = await renderDiner(<BillScreen delay={instant} />, {
    others: ["Nabil"],
    othersFirst: opts.othersFirst,
    before: async (store, { session, me, others }) => {
      await store.setCartLine(session.id, me.id, NASI_LEMAK, 1);
      await store.setCartLine(session.id, others[0].id, TEH_TARIK, 2);
      order = await store.createOrder(session.id);
      if (opts.split !== false) {
        const shares = await store.setBillShares(order.id, "byItem");
        ids.me = shares.find((s) => s.participantId === me.id)!.id;
        ids.nabil = shares.find((s) => s.participantId === others[0].id)!.id;
        nav.search = opts.search?.(ids) ?? "";
      }
    },
  });
  await screen.findByRole("heading", { level: 2, name: "Split the bill" });
  return { ...r, order, shareIds: ids };
}

function shareRow(name: string) {
  return screen.getByRole("listitem", { name });
}

describe("BillScreen", () => {
  it("shows noBill with no orders", async () => {
    await renderDiner(<BillScreen delay={instant} />);
    expect(await screen.findByText("No bill yet. Place an order from the cart.")).toBeInTheDocument();
  });

  it("shows byItem shares with names and amounts", async () => {
    const { store, order, me } = await renderBill();
    expect(screen.getByText(`Total ${formatRM(order.totalSen)} incl. 5% service`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "By item" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Equally" })).toHaveAttribute("aria-pressed", "false");

    const shares = await store.listBillShares(order.id);
    const mine = shares.find((s) => s.participantId === me.id)!;
    const nabils = shares.find((s) => s.participantId !== me.id)!;
    expect(mine.amountSen + nabils.amountSen).toBe(order.totalSen);

    const you = shareRow("You");
    expect(within(you).getByText("Nasi Lemak Ayam")).toBeInTheDocument();
    expect(within(you).getByText(formatRM(mine.amountSen))).toBeInTheDocument();
    expect(within(you).getByText("Not paid")).toBeInTheDocument();
    const nabil = shareRow("Nabil");
    expect(within(nabil).getByText("Teh Tarik")).toBeInTheDocument();
    expect(within(nabil).getByText(formatRM(nabils.amountSen))).toBeInTheDocument();
    expect(within(nabil).getByRole("button", { name: "Pay for Nabil" })).toBeEnabled();
    expect(screen.getByRole("button", { name: `Pay my share · ${formatRM(mine.amountSen)}` })).toBeEnabled();
  });

  it("switching to Equally replaces the shares", async () => {
    const { store, order } = await renderBill();
    fireEvent.click(screen.getByRole("button", { name: "Equally" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Equally" })).toHaveAttribute("aria-pressed", "true"));
    const shares = await store.listBillShares(order.id);
    expect(shares.map((s) => s.method)).toEqual(["equal", "equal"]);
    expect(shares.reduce((n, s) => n + s.amountSen, 0)).toBe(order.totalSen);
    expect(within(shareRow("You")).getByText(formatRM(shares[0].amountSen))).toBeInTheDocument();
    expect(within(shareRow("Nabil")).getByText(formatRM(shares[1].amountSen))).toBeInTheDocument();
  });

  it("One pays with me gives one share of the total", async () => {
    const { store, order, me, others } = await renderBill();
    fireEvent.click(screen.getByRole("button", { name: "One pays" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "One pays" })).toHaveAttribute("aria-pressed", "true"));
    const shares = await store.listBillShares(order.id);
    expect(shares).toEqual([expect.objectContaining({ participantId: me.id, amountSen: order.totalSen, method: "onePays" })]);
    expect(screen.queryByRole("listitem", { name: "Nabil" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: `Pay my share · ${formatRM(order.totalSen)}` })).toBeEnabled();

    // The payer picker changes who pays.
    const picker = screen.getByRole("group", { name: "Who pays?" });
    expect(within(picker).getByRole("button", { name: "You" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(picker).getByRole("button", { name: "Nabil" }));
    await waitFor(async () =>
      expect(await store.listBillShares(order.id)).toEqual([expect.objectContaining({ participantId: others[0].id })]),
    );
    expect(await screen.findByRole("listitem", { name: "Nabil" })).toBeInTheDocument();
  });

  it("offers the split when the order has no shares yet", async () => {
    const { store, order } = await renderBill({ split: false });
    expect(screen.queryByRole("button", { name: /Pay my share/ })).not.toBeInTheDocument();
    for (const name of ["By item", "Equally", "One pays"])
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "By item" }));
    expect(await screen.findByRole("button", { name: /Pay my share/ })).toBeEnabled();
    expect(await store.listBillShares(order.id)).toHaveLength(2);
  });

  it("pay my share through the mock sheet marks it Paid and shows waiting for others", async () => {
    const { store, shareIds } = await renderBill();
    fireEvent.click(screen.getByRole("button", { name: /Pay my share/ }));
    const sheet = await screen.findByRole("dialog", { name: "Simulated payment" });
    expect(within(sheet).getByText("Demo only: no real money moves.")).toBeInTheDocument();
    // Cancel pays nothing.
    fireEvent.click(within(sheet).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect((await store.listBillShares((await store.listOrders())[0].id)).every((s) => !s.paidAt)).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Pay my share/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Pay now" }));
    await waitFor(() => expect(within(shareRow("You")).getByText("Paid")).toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Waiting for 1 more to pay")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pay my share/ })).not.toBeInTheDocument();
    const order = (await store.listOrders())[0];
    expect((await store.listBillShares(order.id)).find((s) => s.id === shareIds.me)!.paidAt).not.toBeNull();
    expect(order.status).toBe("PendingPayment");
  });

  it("the mock sheet is a modal dialog: focus moves in, Escape closes it, focus returns", async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, "showModal");
    try {
      await renderBill();
      const opener = screen.getByRole("button", { name: /Pay my share/ });
      opener.focus();
      fireEvent.click(opener);
      const sheet = await screen.findByRole("dialog", { name: "Simulated payment" });
      expect(sheet.tagName).toBe("DIALOG");
      expect(showModal).toHaveBeenCalledTimes(1);
      expect(sheet).toHaveAttribute("open");
      expect(within(sheet).getByRole("button", { name: "Pay now" })).toHaveFocus();

      fireEvent.keyDown(within(sheet).getByRole("button", { name: "Pay now" }), { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await waitFor(() => expect(screen.getByRole("button", { name: /Pay my share/ })).toHaveFocus());
    } finally {
      showModal.mockRestore();
    }
  });

  it("paying the last share shows sent to kitchen", async () => {
    const { store, order } = await renderBill();
    fireEvent.click(screen.getByRole("button", { name: /Pay my share/ }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Pay now" }));
    await waitFor(() => expect(within(shareRow("You")).getByText("Paid")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Pay for Nabil" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Pay now" }));
    expect(await screen.findByText("Paid. Your order is with the kitchen.")).toBeInTheDocument();
    expect((await store.getOrder(order.id))!.status).toBe("New");
  });

  it("split control is disabled once a share is paid", async () => {
    const { store, shareIds } = await renderBill();
    await act(async () => {
      await store.payBillShare(shareIds.nabil);
    });
    await waitFor(() => expect(within(shareRow("Nabil")).getByText("Paid")).toBeInTheDocument());
    for (const name of ["By item", "Equally", "One pays"]) expect(screen.getByRole("button", { name })).toBeDisabled();
    expect(within(shareRow("Nabil")).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("The split can't change once someone has started paying.")).toBeInTheDocument();
  });

  it("SPLIT_LOCKED from the store (a payment in progress) locks the split and shows the hint", async () => {
    const { store, order } = await renderBill();
    expect(screen.queryByText(/split can't change/)).not.toBeInTheDocument();
    vi.spyOn(store, "setBillShares").mockRejectedValueOnce(new StoreError("SPLIT_LOCKED"));
    fireEvent.click(screen.getByRole("button", { name: "Equally" }));
    expect(await screen.findByText("The split can't change once someone has started paying.")).toBeInTheDocument();
    for (const name of ["By item", "Equally", "One pays"]) expect(screen.getByRole("button", { name })).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect((await store.listBillShares(order.id)).map((s) => s.method)).toEqual(["byItem", "byItem"]);
  });

  it("shows orderTakenByOther from ?notice=taken", async () => {
    await renderBill({ search: () => "notice=taken" });
    expect(screen.getByRole("status")).toHaveTextContent("Someone at your table already placed this order.");
  });

  it("lists my share first", async () => {
    await renderBill({ othersFirst: true });
    const rows = screen.getAllByRole("listitem", { name: /^(You|Nabil)$/ });
    expect(rows.map((r) => within(r).getByText(/^(You|Nabil)$/).textContent)).toEqual(["You", "Nabil"]);
  });

  it("paying a share that was replaced meanwhile closes the sheet with no error", async () => {
    const { store, order } = await renderBill();
    fireEvent.click(screen.getByRole("button", { name: /Pay my share/ }));
    const sheet = await screen.findByRole("dialog");
    // Nabil's phone re-splits the bill while my sheet is open: my share id no longer exists.
    await act(async () => {
      await store.setBillShares(order.id, "equal");
    });
    fireEvent.click(within(sheet).getByRole("button", { name: "Pay now" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Equally" })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect((await store.listBillShares(order.id)).every((s) => s.paidAt === null)).toBe(true);
  });

  it("return status alone never shows Paid", async () => {
    const { store, shareIds } = await renderBill({ search: (ids) => `share=${ids.me}&status_id=1&billcode=abc` });
    expect(screen.getByText("Confirming your payment…")).toBeInTheDocument();
    expect(within(shareRow("You")).queryByText("Paid")).not.toBeInTheDocument();
    expect(within(shareRow("You")).getByText("Not paid")).toBeInTheDocument();

    await act(async () => {
      await store.payBillShare(shareIds.me);
    });
    await waitFor(() => expect(within(shareRow("You")).getByText("Paid")).toBeInTheDocument());
    expect(screen.queryByText("Confirming your payment…")).not.toBeInTheDocument();
  });

  it("status_id=3 shows payment failed and the pay button again", async () => {
    await renderBill({ search: (ids) => `share=${ids.me}&status_id=3` });
    expect(screen.getByRole("alert")).toHaveTextContent("Payment was not completed. You can try again.");
    expect(within(shareRow("You")).getByText("Not paid")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pay my share/ })).toBeEnabled();
  });

  it("ToyyibPay asks the server for a bill and redirects to it", async () => {
    vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_PAYMENTS", "toyyibpay");
    const fetchMock = vi.fn(async () => Response.json({ url: "https://dev.toyyibpay.com/abc123" }));
    vi.stubGlobal("fetch", fetchMock);
    const assign = vi.fn();
    try {
      let shareId = "";
      const r = await renderDiner(<BillScreen delay={instant} assign={assign} />, {
        before: async (store, { session, me }) => {
          await store.setCartLine(session.id, me.id, NASI_LEMAK, 1);
          const order = await store.createOrder(session.id);
          shareId = (await store.setBillShares(order.id, "byItem"))[0].id;
        },
      });
      fireEvent.click(await screen.findByRole("button", { name: /Pay my share/ }));
      await waitFor(() => expect(assign).toHaveBeenCalledWith("https://dev.toyyibpay.com/abc123"));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe("/api/payments/toyyibpay/bill");
      expect(JSON.parse(String(init.body))).toEqual({ shareId, tableToken: r.table.qrToken });
      // Still unpaid until the server's callback lands.
      expect(within(shareRow("You")).getByText("Not paid")).toBeInTheDocument();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
