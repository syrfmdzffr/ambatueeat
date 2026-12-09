import type { Metadata } from "next";
import { Staff } from "@/components/admin/staff";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Staff" };

// Owner only (the `staff` permission); the API checks it on every request.
export default function AdminStaffPage() {
  return (
    <StaffGate permission="staff">
      <Staff />
    </StaffGate>
  );
}
