// ToyyibPay in the browser: asks our server for the share's ToyyibPay bill and redirects to it.
// The browser never sees the secret key and never marks a share paid; the server's callback does.
import { StoreError, isStoreErrorCode } from "@/data/store";
import type { BillShare } from "@/domain/types";
import type { PaymentProvider, PaymentStart } from "./provider";

export class ToyyibPayClient implements PaymentProvider {
  readonly kind = "toyyibpay" as const;

  /** fetchFn defaults to the global fetch, read at call time. */
  constructor(private readonly fetchFn?: typeof fetch) {}

  async startSharePayment(share: BillShare, ctx: { tableToken: string }): Promise<PaymentStart> {
    const doFetch = this.fetchFn ?? fetch;
    const res = await doFetch("/api/payments/toyyibpay/bill", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ shareId: share.id, tableToken: ctx.tableToken }),
      cache: "no-store",
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // handled below
    }
    const body = typeof data === "object" && data !== null ? (data as { url?: unknown; error?: unknown }) : {};
    if (!res.ok) {
      if (isStoreErrorCode(body.error)) throw new StoreError(body.error);
      throw new Error(`ToyyibPay bill request failed with HTTP ${res.status}`);
    }
    if (typeof body.url !== "string" || !/^https:\/\//.test(body.url))
      throw new Error("ToyyibPay bill request returned no payment URL");
    return { kind: "redirect", url: body.url };
  }
}
