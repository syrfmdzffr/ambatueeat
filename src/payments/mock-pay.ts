// MockPay: pays the share at once through the store. Demo mode (BrowserStore) or real mode with
// PAYMENT_PROVIDER=mock (HttpStore -> POST /api/bill-shares/:id/pay, 404 with any other provider).
import type { DataStore } from "@/data/store";
import type { BillShare } from "@/domain/types";
import type { PaymentProvider, PaymentStart } from "./provider";

export class MockPay implements PaymentProvider {
  readonly kind = "mock" as const;

  constructor(private readonly store: DataStore) {}

  // The table token (second argument) is for redirect providers; paying in place does not need it.
  async startSharePayment(share: BillShare): Promise<PaymentStart> {
    const { share: paid, order } = await this.store.payBillShare(share.id);
    return { kind: "paid", share: paid, order };
  }
}
