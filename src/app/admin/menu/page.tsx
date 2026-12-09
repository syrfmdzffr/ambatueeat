import type { Metadata } from "next";
import { Suspense } from "react";
import { MenuItemsPage } from "@/components/admin/menu-items";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Menu items" };

// The list reads ?q (useSearchParams), so it waits inside <Suspense>; the page reads no request data.
export default function AdminMenuPage() {
  return (
    <StaffGate permission="menu">
      <Suspense fallback={<div aria-busy="true" className="h-64 animate-pulse rounded-2xl bg-bg" />}>
        <MenuItemsPage />
      </Suspense>
    </StaffGate>
  );
}
