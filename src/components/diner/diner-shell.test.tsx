import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserStore } from "@/data/browser-store";
import { StoreContextProvider } from "@/data/store-provider";
import { renderWithStore } from "@/test/render-diner";
import { DEMO_TABLE_ID } from "@/demo/co-diners";
import { DinerShell } from "./diner-shell";
import { useDiner } from "./diner-context";
import { MenuScreen } from "./menu-screen";
import { DINER_NAME_KEY, PARTICIPANT_KEY } from "./use-participant";

const nav = vi.hoisted(() => ({ pathname: "/t/x" }));
vi.mock("@/lib/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/env")>()),
  isDemoMode: () => true,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

function MenuStub() {
  const { me, session } = useDiner();
  return (
    <p data-testid="menu-stub" data-session={session.id}>
      Menu for {me.displayName}
    </p>
  );
}

async function availableTable(store: BrowserStore) {
  const table = (await store.listTables()).find((t) => t.status === "Available")!;
  return table;
}

/** Renders the shell for the first Available table. */
async function renderShell() {
  const r = renderWithStore(<div />);
  const table = await availableTable(r.store);
  nav.pathname = `/t/${table.qrToken}`;
  r.rerender(
    <DinerShell tableToken={table.qrToken}>
      <MenuStub />
    </DinerShell>,
  );
  return { ...r, table };
}

async function joinAs(name: string) {
  const input = await screen.findByLabelText("Your name");
  fireEvent.change(input, { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Join table" }));
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  localStorage.clear();
});

describe("DinerShell", () => {
  it("unknown token shows the table-not-found page", async () => {
    renderWithStore(
      <DinerShell tableToken="nope">
        <MenuStub />
      </DinerShell>,
    );
    expect(await screen.findByRole("heading", { name: "Table not found" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByTestId("menu-stub")).not.toBeInTheDocument();
  });

  it("first visit asks for a name, joins, and remembers it", async () => {
    const { store, bus, table, unmount } = await renderShell();
    expect(await screen.findByRole("heading", { name: "Who's eating?" })).toBeInTheDocument();
    await joinAs("Aina");
    const stub = await screen.findByTestId("menu-stub");
    expect(stub).toHaveTextContent("Menu for Aina");
    const sessionId = stub.dataset.session!;
    const view = await store.getSession(sessionId);
    const aina = view.participants.find((p) => p.displayName === "Aina")!;
    expect(localStorage.getItem(PARTICIPANT_KEY(sessionId))).toBe(aina.id);

    // Header, language toggle and tab bar.
    expect(screen.getByText(table.name)).toBeInTheDocument(); // "Table N"
    expect(screen.getByRole("group", { name: "Language" })).toBeInTheDocument();
    const tabs = screen.getByRole("navigation", { name: "Main" });
    expect(within(tabs).getByRole("link", { name: "Menu" })).toHaveAttribute("href", `/t/${table.qrToken}`);
    expect(within(tabs).getByRole("link", { name: "Menu" })).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: "Cart" })).toHaveAttribute("href", `/t/${table.qrToken}/cart`);
    expect(within(tabs).getByRole("link", { name: "My order" })).toHaveAttribute("href", `/t/${table.qrToken}/order`);
    expect(within(tabs).getByRole("link", { name: "Bill" })).toHaveAttribute("href", `/t/${table.qrToken}/bill`);

    unmount();
    render(
      <StoreContextProvider store={store} bus={bus}>
        <DinerShell tableToken={table.qrToken}>
          <MenuStub />
        </DinerShell>
      </StoreContextProvider>,
    );
    expect(await screen.findByTestId("menu-stub")).toHaveTextContent("Menu for Aina");
    expect(screen.queryByRole("heading", { name: "Who's eating?" })).not.toBeInTheDocument();
    expect((await store.getSession(sessionId)).participants).toHaveLength(1);
  });

  it("forgets a remembered participant who is not in the session", async () => {
    const r = renderWithStore(<div />);
    const table = await availableTable(r.store);
    const session = await r.store.openSession(table.id);
    const other = await r.store.openSession((await r.store.listTables()).filter((t) => t.status === "Available")[1].id);
    const stranger = await r.store.joinSession(other.id, "Stranger");
    localStorage.setItem(PARTICIPANT_KEY(session.id), stranger.id);
    r.rerender(
      <DinerShell tableToken={table.qrToken}>
        <MenuStub />
      </DinerShell>,
    );
    expect(await screen.findByRole("heading", { name: "Who's eating?" })).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(PARTICIPANT_KEY(session.id))).toBeNull());
    expect(screen.queryByTestId("menu-stub")).not.toBeInTheDocument();
  });

  it("blank or 41-character name keeps the form with an error", async () => {
    const { store, table } = await renderShell();
    await screen.findByLabelText("Your name");
    for (const name of ["   ", "x".repeat(41)]) {
      await joinAs(name);
      expect(await screen.findByRole("alert")).toHaveTextContent("Enter a name of 1 to 40 characters.");
      expect(screen.getByLabelText("Your name")).toHaveAttribute("aria-invalid", "true");
    }
    const session = await store.openSession(table.id);
    expect((await store.getSession(session.id)).participants).toHaveLength(0);
    expect(screen.queryByTestId("menu-stub")).not.toBeInTheDocument();
  });

  it("another tab's cart change updates the badge", async () => {
    const { store } = await renderShell();
    await joinAs("Aina");
    const sessionId = (await screen.findByTestId("menu-stub")).dataset.session!;
    const zahid = await store.joinSession(sessionId, "Zahid");
    const item = (await store.listItems()).find((i) => i.available)!;
    // The store publishes cart.changed on the bus, as another tab's write would arrive.
    await act(async () => {
      await store.setCartLine(sessionId, zahid.id, item.id, 2);
    });
    const tabs = screen.getByRole("navigation", { name: "Main" });
    await waitFor(() => expect(within(tabs).getByRole("link", { name: /Cart/ })).toHaveTextContent("(2)"));
  });

  it("SESSION_CLOSED shows the session-ended screen", async () => {
    const { store } = await renderShell();
    await joinAs("Aina");
    const sessionId = (await screen.findByTestId("menu-stub")).dataset.session!;
    const aina = (await store.getSession(sessionId)).participants[0];
    const item = (await store.listItems()).find((i) => i.available)!;
    await act(async () => {
      await store.setCartLine(sessionId, aina.id, item.id, 1);
      const order = await store.createOrder(sessionId);
      await store.markOrderPaid(order.id);
      await store.updateOrderStatus(order.id, "Cooking");
      await store.updateOrderStatus(order.id, "Ready");
      await store.updateOrderStatus(order.id, "Served");
    });
    expect(await screen.findByRole("heading", { name: "This table's order is complete" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Main" })).not.toBeInTheDocument();
    expect(localStorage.getItem(DINER_NAME_KEY)).toBe("Aina");

    fireEvent.click(screen.getByRole("button", { name: "Start a new order" }));
    const input = await screen.findByLabelText("Your name");
    expect(input).toHaveValue("Aina");
    await joinAs("Aina");
    const next = await screen.findByTestId("menu-stub");
    expect(next.dataset.session).not.toBe(sessionId);
  });

  it("a SESSION_CLOSED from run() shows the session-ended screen", async () => {
    const seen = vi.fn<(d: ReturnType<typeof useDiner>) => void>();
    function Grab() {
      const d = useDiner();
      seen(d);
      return <p data-testid="menu-stub" data-session={d.session.id} />;
    }
    const r = renderWithStore(<div />);
    const table = await availableTable(r.store);
    r.rerender(
      <DinerShell tableToken={table.qrToken}>
        <Grab />
      </DinerShell>,
    );
    await joinAs("Aina");
    await screen.findByTestId("menu-stub");
    const d = seen.mock.lastCall![0];
    // Close the session behind the shell's back, with no event published.
    vi.spyOn(r.store, "setCartLine").mockRejectedValueOnce(
      new (await import("@/data/store")).StoreError("SESSION_CLOSED"),
    );
    const item = d.items[0];
    await act(async () => {
      await expect(
        d.run((s) => s.setCartLine(d.session.id, d.me.id, item.id, 1)),
      ).rejects.toMatchObject({ code: "SESSION_CLOSED" });
    });
    expect(await screen.findByRole("heading", { name: "This table's order is complete" })).toBeInTheDocument();
  });

  it("demo.reset returns to joining", async () => {
    const { store } = await renderShell();
    await joinAs("Aina");
    const sessionId = (await screen.findByTestId("menu-stub")).dataset.session!;
    act(() => store.reset());
    expect(await screen.findByRole("heading", { name: "Who's eating?" })).toBeInTheDocument();
    expect(screen.getByLabelText("Your name")).toHaveValue("Aina");
    await joinAs("Aina");
    expect((await screen.findByTestId("menu-stub")).dataset.session).not.toBe(sessionId);
  });

  it("demo table shows You, Zahid and Nabil sharing the cart", async () => {
    const r = renderWithStore(<div />);
    const table = (await r.store.listTables()).find((t) => t.id === DEMO_TABLE_ID)!;
    nav.pathname = `/t/${table.qrToken}`;
    r.rerender(
      <DinerShell tableToken={table.qrToken}>
        <MenuScreen />
      </DinerShell>,
    );
    await joinAs("Aina");
    expect(await screen.findByText("3 people sharing this table's cart: You, Zahid, Nabil")).toBeInTheDocument();
    // Zahid's Nasi Lemak and Teh Tarik, and Nabil's Nasi Lemak, are already in the cart.
    const cart = within(screen.getByRole("navigation", { name: "Main" })).getByRole("link", { name: /Cart/ });
    expect(cart).toHaveTextContent("3");
    const session = await r.store.openSession(table.id);
    expect((await r.store.getSession(session.id)).participants.map((p) => p.displayName)).toEqual([
      "Zahid",
      "Nabil",
      "Aina",
    ]);
  });
});
