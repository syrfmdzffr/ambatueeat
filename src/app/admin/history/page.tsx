import type { Metadata } from "next";
import { OrderHistory } from "@/components/admin/order-history";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Order history" };

export default function AdminHistoryPage() {
  return (
    <StaffGate permission="history">
      <OrderHistory />
    </StaffGate>
  );
}
