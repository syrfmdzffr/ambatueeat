import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MenuPage from "@/app/admin/menu/page";
import { renderAdmin } from "@/test/render-admin";
import { MenuItems } from "./menu-items";

const nav = vi.hoisted(() => ({ pathname: "/admin/menu", search: "", push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

beforeEach(() => {
  nav.pathname = "/admin/menu";
  nav.search = "";
  nav.push.mockClear();
  localStorage.clear();
});

const bodyRows = () => within(screen.getAllByRole("rowgroup")[1]).queryAllByRole("row");
const rowOf = (name: string) => screen.getByRole("row", { name: new RegExp(`^${name}`) });

async function ready() {
  await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0));
}

describe("MenuItems", () => {
  it("lists active dishes with price, category and tags", async () => {
    renderAdmin(<MenuItems />);
    await ready();
    expect(bodyRows()).toHaveLength(25);
    const row = within(rowOf("Nasi Lemak Ayam"));
    expect(row.getByText("RM 12.90")).toBeInTheDocument();
    expect(row.getByText("Nasi")).toBeInTheDocument();
    expect(row.getByText("Halal")).toBeInTheDocument();
    expect(row.getByText("Spicy 2/3")).toBeInTheDocument();
    expect(row.getByText("Peanuts")).toBeInTheDocument();
    expect(row.getByRole("link", { name: "Edit Nasi Lemak Ayam" })).toHaveAttribute(
      "href",
      "/admin/menu/item-nasi-lemak-ayam",
    );
  });

  it("?q and category filter the list", async () => {
    renderAdmin(<MenuItems query="teh" />);
    await ready();
    expect(screen.getByRole("searchbox", { name: "Search dishes" })).toHaveValue("teh");
    expect(bodyRows().map((r) => r.querySelector("td")?.textContent)).toEqual([
      expect.stringContaining("Teh Tarik"),
      expect.stringContaining("Thai Iced Tea"),
    ]);
    const select = screen.getByRole("combobox", { name: "Category" });
    fireEvent.change(select, { target: { value: "cat-thai" } });
    expect(screen.getByText("No dishes match these filters.")).toBeInTheDocument();
    fireEvent.change(select, { target: { value: within(select).getByRole("option", { name: /Minuman/ }).getAttribute("value") } });
    expect(bodyRows()).toHaveLength(2);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search dishes" }), { target: { value: "" } });
    expect(bodyRows()).toHaveLength(6);
  });

  it("the page reads ?q from the URL", async () => {
    nav.search = "q=milo";
    renderAdmin(<MenuPage />);
    await ready();
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Menu items" })).toBeInTheDocument();
  });

  it("available switch marks a dish sold out", async () => {
    const { store } = renderAdmin(<MenuItems />);
    await ready();
    const sw = screen.getByRole("switch", { name: "Available: Nasi Lemak Ayam" });
    expect(sw).toHaveAttribute("aria-checked", "true");
    fireEvent.click(sw);
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Available: Nasi Lemak Ayam" })).toHaveAttribute("aria-checked", "false"),
    );
    const item = (await store.listItems()).find((i) => i.id === "item-nasi-lemak-ayam")!;
    expect(item.available).toBe(false);
  });

  it("delete an item used in orders archives it; an unused item disappears", async () => {
    const { store } = renderAdmin(<MenuItems />);
    await ready();
    const fresh = await store.createItem({
      categoryId: "cat-minuman",
      nameEn: "Air Sirap Limau",
      nameBm: "Air Sirap Limau",
      descEn: "",
      descBm: "",
      priceSen: 450,
      imageUrl: null,
      halal: true,
      spiceLevel: 0,
      allergens: [],
      prepTargetMin: 3,
      available: true,
    });
    await waitFor(() => expect(bodyRows()).toHaveLength(26));

    const del = screen.getByRole("button", { name: "Delete Nasi Lemak Ayam" });
    del.focus();
    fireEvent.click(del);
    const dialog = screen.getByRole("dialog", { name: "Delete Nasi Lemak Ayam?" });
    expect(dialog).toHaveTextContent("If it appears in past orders it is archived");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Archived: kept in order history."));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("row", { name: /^Nasi Lemak Ayam/ })).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("checkbox", { name: "Show archived" }));
    const archived = within(rowOf("Nasi Lemak Ayam"));
    expect(archived.getByText("Archived")).toBeInTheDocument();
    expect(archived.queryByRole("button")).not.toBeInTheDocument();
    expect(archived.queryByRole("switch")).not.toBeInTheDocument();
    expect(archived.queryByRole("link")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Delete Air Sirap Limau" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Deleted."));
    await waitFor(() => expect(screen.queryByRole("row", { name: /^Air Sirap Limau/ })).not.toBeInTheDocument());
    expect((await store.listItems()).some((i) => i.id === fresh.id)).toBe(false);
  });

  it("PartTime gets the not-allowed notice", () => {
    renderAdmin(<MenuPage />, { role: "PartTime" });
    expect(screen.getByText("Your role (Part-time) can't open this page.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
