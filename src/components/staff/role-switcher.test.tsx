import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoleSwitcher } from "./role-switcher";
import { DEMO_ROLE_KEY, StaffProvider, useStaff } from "./staff-context";

function Probe() {
  const staff = useStaff();
  return (
    <p data-testid="probe">
      {staff.staff?.name}:{staff.can("menu") ? "menu" : "no-menu"}
    </p>
  );
}

function renderSwitcher(demo: boolean) {
  return render(
    <StaffProvider demo={demo}>
      <RoleSwitcher />
      <Probe />
    </StaffProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

describe("RoleSwitcher", () => {
  it("switching role persists and updates can()", () => {
    renderSwitcher(true);
    const group = screen.getByRole("radiogroup", { name: "View as" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Owner" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("probe")).toHaveTextContent("Asyraf:menu");

    fireEvent.click(screen.getByRole("radio", { name: "Part-time" }));
    expect(screen.getByRole("radio", { name: "Part-time" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Owner" })).toHaveAttribute("aria-checked", "false");
    expect(localStorage.getItem(DEMO_ROLE_KEY)).toBe("PartTime");
    expect(screen.getByTestId("probe")).toHaveTextContent("Aina:no-menu");

    // Arrow keys move and select, as in a radio group.
    fireEvent.keyDown(screen.getByRole("radio", { name: "Part-time" }), { key: "ArrowRight" });
    expect(screen.getByRole("radio", { name: "Owner" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Owner" })).toHaveFocus();
  });

  it("renders nothing in real mode", () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "UNAUTHENTICATED" }, { status: 401 })));
    renderSwitcher(false);
    expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  });

  it("a stored unknown role falls back to Owner", () => {
    localStorage.setItem(DEMO_ROLE_KEY, "Chef");
    renderSwitcher(true);
    expect(screen.getByRole("radio", { name: "Owner" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("probe")).toHaveTextContent("Asyraf:menu");
  });
});
