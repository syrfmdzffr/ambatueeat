import type { Metadata } from "next";
import { ItemForm } from "@/components/admin/item-form";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "New item" };

export default function AdminNewItemPage() {
  return (
    <StaffGate permission="menu">
      <ItemForm itemId={null} />
    </StaffGate>
  );
}
