import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_NOW, renderAdmin } from "@/test/render-admin";
import { Promotions } from "./promotions";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/promotions",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => localStorage.clear());

const now = () => new Date(ADMIN_NOW);
const rowOf = (code: string) => screen.getByRole("row", { name: new RegExp(`^${code}\\b`) });

async function ready() {
  await screen.findByRole("row", { name: /^RAYA10\b/ });
}

function fill(dialog: HTMLElement, label: string, value: string) {
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
}

describe("Promotions", () => {
  it("shows state tags", async () => {
    renderAdmin(<Promotions now={now} />);
    await ready();
    expect(await within(rowOf("RAYA10")).findByText("Active")).toBeInTheDocument();
    expect(within(rowOf("MERDEKA20")).getByText("Expired")).toBeInTheDocument();
    expect(within(rowOf("RAYA10")).getByText("10%")).toBeInTheDocument();
  });

  it("add a promotion with Malaysia dates", async () => {
    const { store } = renderAdmin(<Promotions now={now} />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Add promotion" }));
    const dialog = screen.getByRole("dialog", { name: "Add promotion" });
    fill(dialog, "Code", "eid15");
    expect(within(dialog).getByLabelText("Code")).toHaveValue("EID15");
    fill(dialog, "Percent off", "15");
    fill(dialog, "From", "2026-12-10");
    fill(dialog, "To", "2026-12-31");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const saved = (await store.listPromotions()).find((p) => p.code === "EID15");
    expect(saved).toMatchObject({
      code: "EID15",
      percent: 15,
      validFrom: "2026-12-09T16:00:00.000Z",
      validTo: "2026-12-31T15:59:59.000Z",
      active: true,
    });
    const row = await screen.findByRole("row", { name: /^EID15\b/ });
    expect(within(row).getByText("Scheduled")).toBeInTheDocument();
    expect(row).toHaveTextContent("2026-12-10");
    expect(row).toHaveTextContent("2026-12-31");
  });

  it("refuses percent 0 and an end before the start inline", async () => {
    const { store } = renderAdmin(<Promotions now={now} />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Add promotion" }));
    const dialog = screen.getByRole("dialog", { name: "Add promotion" });
    fill(dialog, "Code", "BAD1");
    fill(dialog, "Percent off", "0");
    fill(dialog, "From", "2026-12-20");
    fill(dialog, "To", "2026-12-10");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    const percent = within(dialog).getByLabelText("Percent off");
    await waitFor(() => expect(percent).toHaveFocus());
    expect(percent).toHaveAccessibleDescription("Enter a whole number from 1 to 100.");
    expect(within(dialog).getByLabelText("To")).toHaveAccessibleDescription("The end date must be on or after the start date.");
    expect(within(dialog).getByLabelText("Code")).not.toHaveAttribute("aria-invalid");
    expect(await store.listPromotions()).toHaveLength(2);
  });

  it("a used code cannot be deleted; switching it off works", async () => {
    const { store } = renderAdmin(<Promotions now={now} />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Delete RAYA10" }));
    const dialog = screen.getByRole("dialog", { name: "Delete RAYA10?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Orders used this code. Switch it off instead.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "Edit RAYA10" }));
    const edit = screen.getByRole("dialog", { name: "Edit promotion" });
    const active = within(edit).getByRole("switch", { name: "Active" });
    expect(active).toHaveAttribute("aria-checked", "true");
    fireEvent.click(active);
    fireEvent.click(within(edit).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(within(rowOf("RAYA10")).getByText("Off")).toBeInTheDocument());
    expect((await store.listPromotions()).find((p) => p.code === "RAYA10")!.active).toBe(false);
  });
});
