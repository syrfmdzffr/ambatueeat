import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_PERMISSIONS, ROLES, can } from "./permissions";

describe("permissions", () => {
  it("PartTime has kitchen and orders only", () => {
    expect([...ROLE_PERMISSIONS.PartTime].sort()).toEqual(["kitchen", "orders"]);
    for (const p of PERMISSIONS) expect(can("PartTime", p)).toBe(p === "kitchen" || p === "orders");
  });

  it("FullTime adds history, dashboard, menu, tables and promotions but not staff or reports", () => {
    expect([...ROLE_PERMISSIONS.FullTime].sort()).toEqual(
      ["dashboard", "history", "kitchen", "menu", "orders", "promotions", "tables"].sort(),
    );
    expect(can("FullTime", "staff")).toBe(false);
    expect(can("FullTime", "reports")).toBe(false);
  });

  it("Owner has every permission", () => {
    for (const p of PERMISSIONS) expect(can("Owner", p)).toBe(true);
  });

  it("no role has no permission", () => {
    expect(can(null, "kitchen")).toBe(false);
    expect(can(undefined, "orders")).toBe(false);
  });

  it("lists the roles Owner first", () => {
    expect(ROLES).toEqual(["Owner", "FullTime", "PartTime"]);
  });
});
