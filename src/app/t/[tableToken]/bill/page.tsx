import { Suspense } from "react";
import { BillScreen } from "@/components/diner/bill-screen";

// BillScreen reads the ToyyibPay return query (useSearchParams), so it waits inside <Suspense>.
export default function DinerBillPage() {
  return (
    <Suspense>
      <BillScreen />
    </Suspense>
  );
}
