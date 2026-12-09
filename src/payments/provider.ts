// The payment step of the bill screen, behind one interface. Browser-safe: picks MockPay (demo
// mode, or PAYMENT_PROVIDER=mock) or ToyyibPayClient, which only asks the server for a bill.
// Neither can mark a share paid on the browser's word in real mode: MockPay's server route exists
// only with the mock provider, and ToyyibPay shares are paid by the server-verified callback.
import type { DataStore } from "@/data/store";
import type { BillShare, Order } from "@/domain/types";
import type { PaymentProvider as PaymentKind } from "@/lib/env";
import { MockPay } from "./mock-pay";
import { ToyyibPayClient } from "./toyyibpay-client";

export type { PaymentKind };

export type PaymentStart =
  | { kind: "paid"; share: BillShare; order: Order }
  | { kind: "redirect"; url: string };

export interface PaymentProvider {
  readonly kind: PaymentKind;
  startSharePayment(share: BillShare, ctx: { tableToken: string }): Promise<PaymentStart>;
}

export function createPaymentProvider(kind: PaymentKind, store: DataStore, fetchFn?: typeof fetch): PaymentProvider {
  return kind === "mock" ? new MockPay(store) : new ToyyibPayClient(fetchFn);
}
