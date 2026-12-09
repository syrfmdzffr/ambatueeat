import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BrowserStore } from "@/data/browser-store";
import { renderDiner } from "@/test/render-diner";
import { MenuScreen } from "./menu-screen";

const nav = vi.hoisted(() => ({ pathname: "/t/x", push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const NASI_LEMAK = "item-nasi-lemak-ayam";

afterEach(() => {
  localStorage.clear();
  nav.push.mockReset();
});

function card(name: string) {
  return screen.getByRole("article", { name });
}

async function myQty(store: BrowserStore, sessionId: string, meId: string, itemId: string) {
  const view = await store.getSession(sessionId);
  return view.lines.find((l) => l.participantId === meId && l.itemId === itemId)?.qty ?? 0;
}

describe("MenuScreen", () => {
  it("shows categories, tags and prices", async () => {
    await renderDiner(<MenuScreen />);
    expect(await screen.findByRole("heading", { level: 1, name: "What are you craving?" })).toBeInTheDocument();
    const chips = screen.getByRole("group", { name: "Categories" });
    expect(within(chips).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "All",
      "Rice",
      "Thai",
      "Sides",
      "Drinks",
    ]);
    expect(within(chips).getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    const nasi = within(card("Nasi Lemak Ayam"));
    expect(nasi.getByText("Halal")).toBeInTheDocument();
    expect(nasi.getByText("Spicy 2/3")).toBeInTheDocument();
    expect(nasi.getByText("Peanuts")).toBeInTheDocument();
    expect(nasi.getByText("RM 12.90")).toBeInTheDocument();
    expect(nasi.getByRole("button", { name: "Add Nasi Lemak Ayam" })).toBeEnabled();
  });

  it("BM toggle translates tags and title", async () => {
    await renderDiner(<MenuScreen />);
    fireEvent.click(screen.getByRole("button", { name: "BM" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Nak makan apa hari ini?" })).toBeInTheDocument();
    const nasi = within(card("Nasi Lemak Ayam"));
    expect(nasi.getByText("Kacang tanah")).toBeInTheDocument();
    expect(nasi.getByText("Pedas 2/3")).toBeInTheDocument();
    expect(nasi.getByRole("button", { name: "Tambah Nasi Lemak Ayam" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Semua" })).toHaveAttribute("aria-pressed", "true");
  });

  it("plain search is unchanged", async () => {
    await renderDiner(<MenuScreen />);
    const search = screen.getByRole("searchbox", { name: "Search or ask the menu" });
    expect(search).toHaveAttribute("placeholder", "Search or ask the menu");
    fireEvent.change(search, { target: { value: "tom yum" } });
    expect(card("Beef Tom Yum")).toBeInTheDocument();
    expect(card("Seafood Tom Yum")).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Nasi Lemak Ayam" })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Match")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Other dishes" })).toBeNull();
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.queryAllByRole("article")).toHaveLength(0);
    expect(screen.getByText('No dishes match "zzz"')).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("ask the menu highlights matches with a Match badge", async () => {
    await renderDiner(<MenuScreen />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search or ask the menu" }), {
      target: { value: "spicy, under RM15, no beef" },
    });
    expect(screen.getByRole("status")).toHaveTextContent(/\d+ dishes match · Spicy · Up to RM 15\.00 · No beef/);
    expect(within(card("Nasi Pad Kra Pao")).getByText("Match")).toBeInTheDocument();
    expect(card("Nasi Pad Kra Pao")).toHaveAccessibleDescription("Match");
    const other = screen.getByRole("heading", { level: 2, name: "Other dishes" });
    const beef = card("Beef Tom Yum");
    expect(within(beef).queryByText("Match")).toBeNull();
    // Beef Tom Yum comes after the "Other dishes" heading; every match comes before it.
    expect(other.compareDocumentPosition(beef) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card("Nasi Pad Kra Pao").compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("BM query works with the BM toggle", async () => {
    await renderDiner(<MenuScreen />);
    fireEvent.click(screen.getByRole("button", { name: "BM" }));
    fireEvent.change(await screen.findByRole("searchbox", { name: "Cari atau tanya menu" }), {
      target: { value: "pedas, bawah RM15, tiada daging" },
    });
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Pedas");
    expect(status).toHaveTextContent("Tiada daging");
    expect(status).toHaveTextContent(/\d+ hidangan sepadan/);
    expect(within(card("Nasi Pad Kra Pao")).getByText("Sepadan")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Hidangan lain" })).toBeInTheDocument();
  });

  it("unknown words are listed", async () => {
    await renderDiner(<MenuScreen />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search or ask the menu" }), {
      target: { value: "spicy and cheap" },
    });
    expect(screen.getByRole("status")).toHaveTextContent("Ignored: cheap");
  });

  it("no Ask AI button without the AI flag", async () => {
    await renderDiner(<MenuScreen />);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search or ask the menu" }), {
      target: { value: "spicy and cheap" },
    });
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ask AI" })).toBeNull();
  });

  it("category chip filters and All resets", async () => {
    await renderDiner(<MenuScreen />);
    const all = screen.getAllByRole("article").length;
    fireEvent.click(screen.getByRole("button", { name: "Thai" }));
    expect(screen.getByRole("button", { name: "Thai" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
    expect(card("Nasi Pad Kra Pao")).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Nasi Lemak Ayam" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getAllByRole("article")).toHaveLength(all);
  });

  it("Add then + then − updates my line", async () => {
    const { store, session, me } = await renderDiner(<MenuScreen />);
    const nasi = () => within(card("Nasi Lemak Ayam"));
    fireEvent.click(nasi().getByRole("button", { name: "Add Nasi Lemak Ayam" }));
    await waitFor(async () => expect(await myQty(store, session.id, me.id, NASI_LEMAK)).toBe(1));
    fireEvent.click(await nasi().findByRole("button", { name: "Add one Nasi Lemak Ayam" }));
    await waitFor(async () => expect(await myQty(store, session.id, me.id, NASI_LEMAK)).toBe(2));
    await waitFor(() => expect(nasi().getByRole("group", { name: "Quantity of Nasi Lemak Ayam" })).toHaveTextContent("2"));
    fireEvent.click(nasi().getByRole("button", { name: "Remove one Nasi Lemak Ayam" }));
    await waitFor(async () => expect(await myQty(store, session.id, me.id, NASI_LEMAK)).toBe(1));
    await waitFor(() => expect(nasi().getByRole("group", { name: "Quantity of Nasi Lemak Ayam" })).toHaveTextContent("1"));
    fireEvent.click(nasi().getByRole("button", { name: "Remove one Nasi Lemak Ayam" }));
    await waitFor(async () => {
      const view = await store.getSession(session.id);
      expect(view.lines.find((l) => l.itemId === NASI_LEMAK)).toBeUndefined();
    });
    expect(await nasi().findByRole("button", { name: "Add Nasi Lemak Ayam" })).toBeInTheDocument();
  });

  it("keeps a line's remarks when the quantity changes", async () => {
    const { store, session, me } = await renderDiner(<MenuScreen />);
    await act(async () => {
      await store.setCartLine(session.id, me.id, NASI_LEMAK, 1, "no egg");
    });
    fireEvent.click(await within(card("Nasi Lemak Ayam")).findByRole("button", { name: "Add one Nasi Lemak Ayam" }));
    await waitFor(async () => expect(await myQty(store, session.id, me.id, NASI_LEMAK)).toBe(2));
    const line = (await store.getSession(session.id)).lines.find((l) => l.itemId === NASI_LEMAK)!;
    expect(line.remarks).toBe("no egg");
  });

  it("shows the table's cart and the View cart bar", async () => {
    const { store, session, others, table } = await renderDiner(<MenuScreen />, { others: ["Zahid", "Nabil"] });
    expect(screen.getByText("3 people sharing this table's cart: You, Zahid, Nabil")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /View cart/ })).not.toBeInTheDocument();
    await act(async () => {
      await store.setCartLine(session.id, others[0].id, NASI_LEMAK, 1);
    });
    expect(await screen.findByRole("link", { name: /View cart · 1 item(?!s)/ })).toBeInTheDocument();
    await act(async () => {
      await store.setCartLine(session.id, others[0].id, NASI_LEMAK, 2);
    });
    const bar = await screen.findByRole("link", { name: /View cart · 2 items/ });
    expect(bar).toHaveAttribute("href", `/t/${table.qrToken}/cart`);
    expect(bar).toHaveTextContent("RM 25.80");
  });

  it("sold-out item is shown but cannot be added", async () => {
    await renderDiner(<MenuScreen />, { before: (s) => s.setItemAvailable(NASI_LEMAK, false) });
    const nasi = within(card("Nasi Lemak Ayam"));
    expect(nasi.getByText("Sold out")).toBeInTheDocument();
    expect(nasi.getByRole("button", { name: "Add Nasi Lemak Ayam" })).toBeDisabled();
  });

  it("item selling out after render shows the sold-out message", async () => {
    const { store, session, me } = await renderDiner(<MenuScreen />);
    await store.setItemAvailable(NASI_LEMAK, false);
    fireEvent.click(within(card("Nasi Lemak Ayam")).getByRole("button", { name: "Add Nasi Lemak Ayam" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nasi Lemak Ayam just sold out.");
    expect(await myQty(store, session.id, me.id, NASI_LEMAK)).toBe(0);
    // The menu reloads, so the card now says so too.
    expect(await within(card("Nasi Lemak Ayam")).findByText("Sold out")).toBeInTheDocument();
  });
});
