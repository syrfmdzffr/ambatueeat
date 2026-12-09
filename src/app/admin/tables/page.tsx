import type { Metadata } from "next";
import { Tables } from "@/components/admin/tables";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Tables & QR" };

export default function AdminTablesPage() {
  return (
    <StaffGate permission="tables">
      <Tables />
    </StaffGate>
  );
}
