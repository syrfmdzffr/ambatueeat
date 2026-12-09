import type { Metadata } from "next";
import { Reports } from "@/components/admin/reports";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Reports" };

export default function AdminReportsPage() {
  return (
    <StaffGate permission="reports">
      <Reports />
    </StaffGate>
  );
}
