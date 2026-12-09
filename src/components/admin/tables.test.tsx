import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderAdmin } from "@/test/render-admin";
import { QrSheet } from "./qr-sheet";
import { Tables } from "./tables";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/tables",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_BASE_URL", undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const bodyRows = () => within(screen.getAllByRole("rowgroup")[1]).queryAllByRole("row");
const rowOf = (name: string) => screen.getByRole("row", { name: new RegExp(`^${name}\\b`) });

async function ready() {
  await waitFor(() => expect(bodyRows().length).toBeGreaterThan(0));
}

function fill(dialog: HTMLElement, label: string, value: string) {
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
}

describe("Tables", () => {
  it("lists active tables with status and QR", async () => {
    renderAdmin(<Tables />);
    await ready();
    expect(bodyRows()).toHaveLength(12);
    for (const n of [3, 7, 10]) expect(within(rowOf(`Table ${n}`)).getByText("Occupied")).toBeInTheDocument();
    expect(within(rowOf("Table 1")).getByText("Available")).toBeInTheDocument();
    expect(await within(rowOf("Table 1")).findByRole("img", { name: "QR code for Table 1" })).toBeInTheDocument();
  });

  it("add and rename a table", async () => {
    const { store } = renderAdmin(<Tables />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Add table" }));
    const add = screen.getByRole("dialog", { name: "Add table" });
    fill(add, "Table name", "Patio 1");
    fireEvent.click(within(add).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(bodyRows()).toHaveLength(13));
    // Labels go through tableLabel, as on the kitchen board and the diner app.
    const patio = rowOf("Table Patio 1");
    expect(within(patio).getByText("Available")).toBeInTheDocument();
    expect(await within(patio).findByRole("img", { name: "QR code for Table Patio 1" })).toBeInTheDocument();
    expect((await store.listTables()).some((t) => t.name === "Patio 1")).toBe(true);

    fireEvent.click(within(rowOf("Table 3")).getByRole("button", { name: "Rename" }));
    const rename = screen.getByRole("dialog", { name: "Rename Table 3" });
    expect(within(rename).getByLabelText("Table name")).toHaveValue("Table 3");
    fill(rename, "Table name", "table 4");
    fireEvent.click(within(rename).getByRole("button", { name: "Save" }));
    expect(await within(rename).findByRole("alert")).toHaveTextContent("That name or code is already taken.");
  });

  it("occupied tables cannot be deleted or re-tokened", async () => {
    renderAdmin(<Tables />);
    await ready();
    const row = within(rowOf("Table 3"));
    expect(row.getByRole("button", { name: "Delete" })).toBeDisabled();
    expect(row.getByRole("button", { name: "New QR code" })).toBeDisabled();
    expect(row.getByText("Wait until the table is free.")).toBeInTheDocument();
    expect(row.getByRole("button", { name: "Delete" })).toHaveAccessibleDescription("Wait until the table is free.");
    expect(within(rowOf("Table 1")).getByRole("button", { name: "Delete" })).toBeEnabled();
  });

  it("new QR code asks first and changes the token", async () => {
    const { store } = renderAdmin(<Tables />);
    await ready();
    const before = (await store.listTables()).find((t) => t.id === "table-1")!;
    fireEvent.click(within(rowOf("Table 1")).getByRole("button", { name: "New QR code" }));
    const dialog = screen.getByRole("dialog", { name: "New QR code for Table 1?" });
    expect(dialog).toHaveTextContent("Printed QR for Table 1 will stop working.");
    fireEvent.click(within(dialog).getByRole("button", { name: "New QR code" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const after = (await store.listTables()).find((t) => t.id === "table-1")!;
    expect(after.qrToken).not.toBe(before.qrToken);
    expect(await store.getTableByToken(before.qrToken)).toBeNull();
    await waitFor(() =>
      expect(within(rowOf("Table 1")).getByRole("figure")).toHaveTextContent(`http://localhost:3000/t/${after.qrToken}`),
    );
  });

  it("deleting a table with history archives it", async () => {
    const { store } = renderAdmin(<Tables />);
    await ready();
    fireEvent.click(within(rowOf("Table 1")).getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete Table 1?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Archived: kept in order history.")).toBeInTheDocument();
    await waitFor(() => expect(bodyRows()).toHaveLength(11));
    expect(screen.queryByRole("row", { name: /^Table 1\b/ })).not.toBeInTheDocument();
    expect((await store.listTables()).find((t) => t.id === "table-1")!.archived).toBe(true);
  });

  it("print sheet shows one QR card per active table with its URL", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    renderAdmin(<QrSheet />);
    await waitFor(() => expect(screen.getAllByRole("figure")).toHaveLength(12));
    for (const fig of screen.getAllByRole("figure")) expect(fig).toHaveTextContent("/t/");
    expect(screen.getAllByText("Scan to order")).toHaveLength(12);
    fireEvent.click(screen.getByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
