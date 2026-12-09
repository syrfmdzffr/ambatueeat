import type { Metadata } from "next";
import { Categories } from "@/components/admin/categories";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Categories" };

export default function AdminCategoriesPage() {
  return (
    <StaffGate permission="menu">
      <Categories />
    </StaffGate>
  );
}
