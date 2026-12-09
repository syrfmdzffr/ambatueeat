import type { Metadata } from "next";
import { Suspense } from "react";
import { Invoice } from "@/components/admin/invoice";
import { StaffGate } from "@/components/staff/staff-gate";

export const metadata: Metadata = { title: "Invoice" };

// The order id is runtime data (Cache Components): only the invoice waits for it inside <Suspense>,
// as in src/app/t/[tableToken]/layout.tsx.
export default function AdminInvoicePage({ params }: { params: Promise<{ orderId: string }> }) {
  return (
    <StaffGate permission="history">
      <Suspense fallback={<div aria-busy="true" className="mx-auto h-96 w-full max-w-3xl animate-pulse rounded-2xl bg-bg" />}>
        {params.then(({ orderId }) => (
          <Invoice orderId={orderId} />
        ))}
      </Suspense>
    </StaffGate>
  );
}
