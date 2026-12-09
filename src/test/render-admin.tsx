// Test helper: renders admin UI against an in-memory BrowserStore with a fixed clock, as a demo
// staff member whose role the test picks. The RoleSwitcher works (it changes the role in memory,
// never localStorage). The test file must vi.mock("next/navigation").
import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import { vi } from "vitest";
import { AdminShell } from "@/components/admin/admin-shell";
import { DEMO_STAFF, StaffContextProvider, type StaffContextValue } from "@/components/staff/staff-context";
import { can } from "@/domain/permissions";
import type { Role } from "@/domain/types";
import { renderWithStore } from "./render-diner";

/** 7:00 PM on 9 Dec 2026 in Kuala Lumpur. */
export const ADMIN_NOW = new Date("2026-12-09T11:00:00.000Z");

export interface RenderAdminOptions {
  /** Defaults to Owner. */
  role?: Role;
  /** The store's clock. Defaults to ADMIN_NOW. */
  now?: () => Date;
  /** Render inside <AdminShell>. */
  withShell?: boolean;
  /** The staff context's mode. Defaults to true (demo); false shows real-mode-only UI such as Set password. */
  demo?: boolean;
}

function DemoStaff({
  initial,
  demo,
  refresh,
  children,
}: {
  initial: Role;
  demo: boolean;
  refresh: () => Promise<void>;
  children: ReactNode;
}) {
  const [role, setRole] = useState<Role>(initial);
  const value = useMemo<StaffContextValue>(
    () => ({
      demo,
      status: "signedIn",
      staff: DEMO_STAFF[role],
      can: (p) => can(role, p),
      signIn: async () => ({ ok: false, reason: "error" }),
      signOut: async () => {},
      refresh,
      setDemoRole: setRole,
    }),
    [role, demo, refresh],
  );
  return <StaffContextProvider value={value}>{children}</StaffContextProvider>;
}

export function renderAdmin(ui: ReactElement, opts: RenderAdminOptions = {}) {
  const now = opts.now ?? (() => new Date(ADMIN_NOW));
  /** StaffContextValue.refresh: what pages call after an UNAUTHENTICATED error. */
  const staffRefresh = vi.fn(async () => {});
  const wrap = (node: ReactNode) => (
    <DemoStaff initial={opts.role ?? "Owner"} demo={opts.demo ?? true} refresh={staffRefresh}>
      {opts.withShell ? <AdminShell>{node}</AdminShell> : node}
    </DemoStaff>
  );
  const r = renderWithStore(wrap(ui), { now });
  const rerender = (next: ReactNode) => r.rerender(wrap(next));
  return { ...r, rerender, staffRefresh };
}
