import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderAdmin } from "@/test/render-admin";
import { Categories } from "./categories";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/categories",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => localStorage.clear());

const bodyRows = () => within(screen.getAllByRole("rowgroup")[1]).queryAllByRole("row");
const rowNames = () => bodyRows().map((r) => r.querySelector("td")?.textContent ?? "");

async function ready() {
  await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0));
}

function fill(dialog: HTMLElement, label: string, value: string) {
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
}

describe("Categories", () => {
  it("lists categories in sort order with item counts", async () => {
    renderAdmin(<Categories />);
    await ready();
    expect(rowNames()).toEqual([
      expect.stringContaining("Nasi"),
      expect.stringContaining("Masakan Thai"),
      expect.stringContaining("Lauk"),
      expect.stringContaining("Minuman"),
    ]);
    expect(within(bodyRows()[0]).getByText("7 dishes")).toBeInTheDocument();
    expect(within(bodyRows()[3]).getByText("6 dishes")).toBeInTheDocument();
  });

  it("counts archived dishes separately", async () => {
    const r = renderAdmin(<div />);
    await r.store.deleteItem("item-nasi-lemak-ayam");
    r.rerender(<Categories />);
    await ready();
    expect(within(bodyRows()[0]).getByText("6 dishes")).toBeInTheDocument();
    expect(within(bodyRows()[0]).getByText("1 archived")).toBeInTheDocument();
  });

  it("add and rename a category", async () => {
    const { store } = renderAdmin(<Categories />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    const dialog = screen.getByRole("dialog", { name: "Add category" });
    expect(within(dialog).getByLabelText("Sort order")).toHaveValue("5");
    fill(dialog, "Name (Malay)", "Pencuci mulut");
    fill(dialog, "Name (English)", "Desserts");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(rowNames()).toHaveLength(5));
    expect(rowNames()[4]).toContain("Desserts");
    expect(rowNames()[4]).toContain("Pencuci mulut");
    expect(within(bodyRows()[4]).getByText("0 dishes")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Edit Desserts" }));
    const edit = screen.getByRole("dialog", { name: "Edit category" });
    expect(within(edit).getByLabelText("Name (Malay)")).toHaveValue("Pencuci mulut");
    fill(edit, "Name (Malay)", "Manisan");
    fireEvent.click(within(edit).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(rowNames()[4]).toContain("Manisan"));
    expect((await store.listCategories()).find((c) => c.nameEn === "Desserts")!.nameBm).toBe("Manisan");
  });

  it("a category with dishes cannot be deleted", async () => {
    const { store } = renderAdmin(<Categories />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Delete Rice" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Rice?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Move or delete this category's dishes first.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect((await store.listCategories()).some((c) => c.id === "cat-nasi")).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(rowNames()).toHaveLength(4);
  });

  it("an empty category deletes", async () => {
    const r = renderAdmin(<div />);
    await r.store.createCategory({ nameEn: "Specials", nameBm: "Istimewa", sortOrder: 9 });
    r.rerender(<Categories />);
    await waitFor(() => expect(bodyRows()).toHaveLength(5));
    fireEvent.click(screen.getByRole("button", { name: "Delete Specials" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(bodyRows()).toHaveLength(4));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect((await r.store.listCategories()).some((c) => c.nameEn === "Specials")).toBe(false);
  });

  it("names over 60 characters are refused inline", async () => {
    const { store } = renderAdmin(<Categories />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    const dialog = screen.getByRole("dialog");
    fill(dialog, "Name (English)", "x".repeat(61));
    fill(dialog, "Name (Malay)", "Pendek");
    fill(dialog, "Sort order", "abc");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    const name = within(dialog).getByLabelText("Name (English)");
    await waitFor(() => expect(name).toHaveFocus());
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Enter 1 to 60 characters.");
    expect(within(dialog).getByLabelText("Sort order")).toHaveAccessibleDescription("Enter a whole number from 0 to 999.");
    expect(within(dialog).getByLabelText("Name (Malay)")).not.toHaveAttribute("aria-invalid");
    expect(await store.listCategories()).toHaveLength(4);
  });
});
