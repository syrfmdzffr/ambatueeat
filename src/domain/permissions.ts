// Who may see which screen and call which route. The server checks these per route
// (handleStaffApi); the UI only uses them to decide what to show.
import type { Role } from "./types";

export const PERMISSIONS = [
  "kitchen",
  "orders",
  "history",
  "dashboard",
  "menu",
  "tables",
  "promotions",
  "staff",
  "reports",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLES: readonly Role[] = ["Owner", "FullTime", "PartTime"];

export const ROLE_PERMISSIONS: Readonly<Record<Role, readonly Permission[]>> = {
  PartTime: ["kitchen", "orders"],
  FullTime: ["kitchen", "orders", "history", "dashboard", "menu", "tables", "promotions"],
  Owner: PERMISSIONS,
};

/** True when `role` holds permission `p`. No role holds nothing. */
export function can(role: Role | null | undefined, p: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(p) ?? false;
}
