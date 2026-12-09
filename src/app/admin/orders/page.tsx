import type { Metadata } from "next";
import { LiveOrders } from "@/components/admin/live-orders";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Live orders" };

export default function AdminLiveOrdersPage() {
  return (
    <StaffGate permission="orders">
      <LiveOrders />
    </StaffGate>
  );
}
