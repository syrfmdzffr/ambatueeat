import type { Metadata } from "next";
import { Promotions } from "@/components/admin/promotions";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Promotions" };

export default function AdminPromotionsPage() {
  return (
    <StaffGate permission="promotions">
      <Promotions />
    </StaffGate>
  );
}
