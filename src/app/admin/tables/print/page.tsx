import type { Metadata } from "next";
import { QrSheet } from "@/components/admin/qr-sheet";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "QR sheet" };

// The shell is print:hidden, so printing this page puts only the QR cards on paper.
export default function AdminQrSheetPage() {
  return (
    <StaffGate permission="tables">
      <QrSheet />
    </StaffGate>
  );
}
