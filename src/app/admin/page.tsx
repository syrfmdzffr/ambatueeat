import type { Metadata } from "next";
import { AdminHome } from "@/components/admin/admin-home";
import { StaffGate } from "@/components/staff/staff-gate";

// Written out: the layout's title template does not apply to a page in its own segment.
export const metadata: Metadata = { title: "Dashboard · Admin · AmbatueEat" };

// No permission on the gate: AdminHome sends a role without the dashboard to its first screen.
export default function AdminPage() {
  return (
    <StaffGate>
      <AdminHome />
    </StaffGate>
  );
}
