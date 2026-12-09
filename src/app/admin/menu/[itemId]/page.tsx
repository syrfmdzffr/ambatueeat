import type { Metadata } from "next";
import { Suspense } from "react";
import { ItemForm } from "@/components/admin/item-form";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Edit item" };

// The item id is runtime data (Cache Components): only the form waits for it inside <Suspense>,
// as in src/app/t/[tableToken]/layout.tsx.
export default function AdminEditItemPage({ params }: { params: Promise<{ itemId: string }> }) {
  return (
    <StaffGate permission="menu">
      <Suspense fallback={<div aria-busy="true" className="h-96 animate-pulse rounded-2xl bg-bg" />}>
        {params.then(({ itemId }) => (
          <ItemForm itemId={itemId} />
        ))}
      </Suspense>
    </StaffGate>
  );
}
