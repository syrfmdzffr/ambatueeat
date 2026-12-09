import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StaffPage from "@/app/admin/staff/page";
import { renderAdmin } from "@/test/render-admin";
import { Staff } from "./staff";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/staff",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const rowOf = (name: string) => screen.getByRole("row", { name: new RegExp(`^${name}\\b`) });

async function ready() {
  await screen.findByRole("row", { name: /^Aina\b/ });
}

function fill(dialog: HTMLElement, label: string, value: string) {
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });
}

describe("Staff", () => {
  it("Owner sees staff with IDs, roles and rates", async () => {
    renderAdmin(<Staff />);
    await ready();
    const aina = within(rowOf("Aina"));
    expect(aina.getByText("emp-aina")).toBeInTheDocument();
    expect(aina.getAllByText("Part-time")).toHaveLength(2);
    expect(aina.getByText("RM 11.00/h")).toBeInTheDocument();
    const asyraf = within(rowOf("Asyraf"));
    expect(asyraf.getByText("Owner")).toBeInTheDocument();
    expect(asyraf.getByText("—")).toBeInTheDocument();
  });

  it("add a part-timer with an hourly rate in RM", async () => {
    const { store } = renderAdmin(<Staff />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Add staff" }));
    const dialog = screen.getByRole("dialog", { name: "Add staff" });
    fill(dialog, "Name", "Siti");
    fill(dialog, "Role", "PartTime");
    expect(within(dialog).getByLabelText("Employment type")).toHaveValue("PartTime");
    fill(dialog, "Hourly rate", "12");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect((await store.listEmployees()).find((e) => e.name === "Siti")).toMatchObject({
      role: "PartTime",
      type: "PartTime",
      hourlyRateSen: 1200,
    });
    expect(await within(await screen.findByRole("row", { name: /^Siti\b/ })).findByText("RM 12.00/h")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add staff" }));
    const again = screen.getByRole("dialog", { name: "Add staff" });
    fill(again, "Employment type", "PartTime");
    expect(within(again).getByLabelText("Hourly rate")).toBeInTheDocument();
    fill(again, "Employment type", "FullTime");
    expect(within(again).queryByLabelText("Hourly rate")).not.toBeInTheDocument();
  });

  it("the last Owner cannot be demoted or deleted", async () => {
    const { store } = renderAdmin(<Staff />);
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Edit Asyraf" }));
    const edit = screen.getByRole("dialog", { name: "Edit staff" });
    fill(edit, "Role", "FullTime");
    fireEvent.click(within(edit).getByRole("button", { name: "Save" }));
    expect(await within(edit).findByRole("alert")).toHaveTextContent("Keep at least one Owner.");
    fireEvent.click(within(edit).getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getByRole("button", { name: "Delete Asyraf" }));
    const del = screen.getByRole("dialog", { name: "Delete Asyraf?" });
    fireEvent.click(within(del).getByRole("button", { name: "Delete" }));
    expect(await within(del).findByRole("alert")).toHaveTextContent("Keep at least one Owner.");
    expect((await store.listEmployees()).find((e) => e.id === "emp-asyraf")!.role).toBe("Owner");
  });

  it("FullTime gets the not-allowed notice", () => {
    renderAdmin(<StaffPage />, { role: "FullTime" });
    expect(screen.getByText("Your role (Full-time) can't open this page.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("demo mode shows no Set password", async () => {
    renderAdmin(<Staff />);
    await ready();
    expect(screen.queryByRole("button", { name: /Set password/ })).not.toBeInTheDocument();
    expect(screen.getByText("Demo mode has no sign-in, so there are no passwords.")).toBeInTheDocument();
  });

  it("real mode: Set password checks the rule and calls the API", async () => {
    const fetchMock = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    renderAdmin(<Staff />, { demo: false });
    await ready();
    expect(screen.queryByText("Demo mode has no sign-in, so there are no passwords.")).not.toBeInTheDocument();
    // Your own row (Asyraf) has no Delete in real mode.
    expect(screen.queryByRole("button", { name: "Delete Asyraf" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Aina" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Set password for Aina" }));
    const dialog = screen.getByRole("dialog", { name: "Set password for Aina" });
    fill(dialog, "New password", "short");
    fill(dialog, "Confirm password", "short");
    fireEvent.click(within(dialog).getByRole("button", { name: "Set password" }));
    await waitFor(() => expect(within(dialog).getByLabelText("New password")).toHaveAccessibleDescription("Use 8 to 72 characters."));

    fill(dialog, "New password", "a-long-password");
    fill(dialog, "Confirm password", "a-long-passw0rd");
    fireEvent.click(within(dialog).getByRole("button", { name: "Set password" }));
    await waitFor(() => expect(within(dialog).getByLabelText("Confirm password")).toHaveAccessibleDescription("Passwords don't match."));
    expect(within(dialog).getByLabelText("New password")).not.toHaveAttribute("aria-invalid");
    expect(fetchMock).not.toHaveBeenCalled();

    fill(dialog, "Confirm password", "a-long-password");
    fireEvent.click(within(dialog).getByRole("button", { name: "Set password" }));
    expect(await screen.findByText("Password set. Aina is signed out everywhere.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/staff/emp-aina/password");
    expect(init.method).toBe("PUT");
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual({ password: "a-long-password" });
  });
});
