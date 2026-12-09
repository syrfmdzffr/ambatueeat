import { Suspense } from "react";
import { DinerLoading, DinerShell } from "@/components/diner/diner-shell";

// The diner app for one table, reached from the table's QR code. The token is runtime data
// (Cache Components): the layout itself does not await params, so the loading shell is
// prerendered and only the token-dependent part waits inside <Suspense>.
export default function DinerLayout({ children, params }: LayoutProps<"/t/[tableToken]">) {
  return (
    <Suspense fallback={<DinerLoading />}>
      {params.then(({ tableToken }) => (
        <DinerShell tableToken={tableToken}>{children}</DinerShell>
      ))}
    </Suspense>
  );
}
