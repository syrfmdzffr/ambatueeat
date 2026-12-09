import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderAdmin } from "@/test/render-admin";
import { draftFromItem, draftToInput, ItemForm } from "./item-form";

const nav = vi.hoisted(() => ({ pathname: "/admin/menu/new", push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => ({ push: nav.push, replace: nav.replace, back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  nav.pathname = "/admin/menu/new";
  nav.push.mockClear();
  localStorage.clear();
});

const field = (label: string) => screen.getByLabelText(label);
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

describe("ItemForm", () => {
  it("price typed in RM is saved in sen", async () => {
    const { store } = renderAdmin(<ItemForm itemId={null} />, { withShell: true });
    await screen.findByLabelText("Name (English)");
    expect(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByText("New item")).toBeInTheDocument();
    const category = field("Category");
    fireEvent.change(category, {
      target: { value: within(category).getByRole("option", { name: /Minuman/ }).getAttribute("value") },
    });
    type("Name (English)", "Air Sirap Limau");
    type("Name (Malay)", "Air Sirap Limau");
    type("Price", "4.5");
    type("Prep target (minutes)", "3");
    fireEvent.click(screen.getByRole("checkbox", { name: "Dairy" }));
    save();
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/admin/menu"));
    const item = (await store.listItems()).find((i) => i.nameEn === "Air Sirap Limau")!;
    expect(item).toMatchObject({
      categoryId: "cat-minuman",
      priceSen: 450,
      allergens: ["dairy"],
      spiceLevel: 0,
      imageUrl: null,
      prepTargetMin: 3,
      available: true,
    });
  });

  it("shows field errors from the shared rules and focuses the first", async () => {
    const { store } = renderAdmin(<ItemForm itemId={null} />);
    await screen.findByLabelText("Name (English)");
    const before = (await store.listItems()).length;
    type("Name (Malay)", "Sesuatu");
    type("Price", "12.999");
    type("Prep target (minutes)", "0");
    type("Image URL", "javascript:alert(1)");
    save();
    await waitFor(() => expect(field("Name (English)")).toHaveFocus());
    for (const [label, message] of [
      ["Name (English)", "Enter 1 to 60 characters."],
      ["Price", "Enter a price from 0.01 to 9999.99, with at most 2 decimals."],
      ["Prep target (minutes)", "Enter whole minutes from 1 to 120."],
      ["Image URL", "Use an http or https link of up to 500 characters."],
    ]) {
      expect(field(label)).toHaveAttribute("aria-invalid", "true");
      expect(field(label)).toHaveAccessibleDescription(expect.stringContaining(message));
    }
    expect(field("Name (Malay)")).not.toHaveAttribute("aria-invalid");
    expect((await store.listItems()).length).toBe(before);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("edit prefills and saves", async () => {
    nav.pathname = "/admin/menu/item-teh-tarik";
    const { store } = renderAdmin(<ItemForm itemId="item-teh-tarik" />, { withShell: true });
    await waitFor(() => expect(field("Price")).toHaveValue("3.50"));
    expect(field("Name (English)")).toHaveValue("Teh Tarik");
    // The breadcrumb extra is set in an effect after the form fills.
    expect(await within(screen.getByRole("navigation", { name: "Breadcrumb" })).findByText("Teh Tarik")).toBeInTheDocument();
    type("Price", "3.80");
    save();
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/admin/menu"));
    expect((await store.listItems()).find((i) => i.id === "item-teh-tarik")!.priceSen).toBe(380);
  });

  it("spice level is a 0–3 radio group", async () => {
    const { store } = renderAdmin(<ItemForm itemId="item-teh-tarik" />);
    const group = await screen.findByRole("radiogroup", { name: "Spice level" });
    expect(within(group).getAllByRole("radio")).toHaveLength(4);
    expect(within(group).getByRole("radio", { name: "Not spicy" })).toBeChecked();
    fireEvent.click(within(group).getByRole("radio", { name: "Very spicy" }));
    save();
    await waitFor(() => expect(nav.push).toHaveBeenCalled());
    expect((await store.listItems()).find((i) => i.id === "item-teh-tarik")!.spiceLevel).toBe(3);
  });

  it("an archived item cannot be edited", async () => {
    const r = renderAdmin(<div />);
    expect(await r.store.deleteItem("item-nasi-lemak-ayam")).toEqual({ archived: true });
    r.rerender(<ItemForm itemId="item-nasi-lemak-ayam" />);
    expect(await screen.findByText(/This dish is archived\./)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to menu items" })).toHaveAttribute("href", "/admin/menu");
  });

  it("an unknown item says so", async () => {
    renderAdmin(<ItemForm itemId="item-nope" />);
    expect(await screen.findByText("This dish doesn't exist.")).toBeInTheDocument();
  });
});

describe("draftToInput", () => {
  it("parses RM without float drift and keeps the rules' errors", () => {
    const d = { ...draftFromItem(null, [{ id: "cat-a", nameEn: "A", nameBm: "A", sortOrder: 1 }]), nameEn: "X", nameBm: "X" };
    expect(draftToInput({ ...d, price: "1.15", prepTargetMin: "5" })).toEqual({
      input: expect.objectContaining({ categoryId: "cat-a", priceSen: 115, prepTargetMin: 5 }),
    });
    expect(draftToInput({ ...d, price: "abc", prepTargetMin: "2.5" })).toEqual({
      errors: { priceSen: "format", prepTargetMin: "outOfRange" },
    });
  });
});
