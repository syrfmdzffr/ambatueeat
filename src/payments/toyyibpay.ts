// SERVER-ONLY. Import only from route handlers (src/app/api/payments/...): this module handles the
// ToyyibPay secret key. The key travels only in POST bodies; it never goes in a URL, a log line or
// an error message.
// ToyyibPay API reference: https://toyyibpay.com/apireference/ (sandbox: dev.toyyibpay.com).

export interface ToyyibPayConfig {
  /** e.g. https://dev.toyyibpay.com (no trailing slash). */
  baseUrl: string;
  secretKey: string;
  categoryCode: string;
  /** This app's public origin, for return and callback URLs (no trailing slash). */
  publicBaseUrl: string;
}

/** The fields of a getBillTransactions entry that payment checks read. */
export interface ToyyibTransaction {
  /** "1" paid, "2" pending, "3" failed. */
  billpaymentStatus: string;
  /** Ringgit with decimals, e.g. "17.85". */
  billpaymentAmount: string;
  billExternalReferenceNo: string;
}

export class ToyyibPayError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "ToyyibPayError";
  }
}

export interface CreateBillInput {
  amountSen: number;
  billName: string;
  billDescription: string;
  /** Our share id, echoed back as billExternalReferenceNo and the callback's order_id. */
  externalRef: string;
  returnUrl: string;
  callbackUrl: string;
}

/** ToyyibPay bill codes are short alphanumeric strings; anything else is refused. */
const BILL_CODE = /^[A-Za-z0-9]{1,64}$/;

export function isValidBillCode(v: unknown): v is string {
  return typeof v === "string" && BILL_CODE.test(v);
}

export class ToyyibPayApi {
  constructor(
    private readonly cfg: ToyyibPayConfig,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  get publicBaseUrl(): string {
    return this.cfg.publicBaseUrl;
  }

  /** The page where the payer pays a bill. */
  paymentUrl(billCode: string): string {
    return `${this.cfg.baseUrl}/${billCode}`;
  }

  async createBill(i: CreateBillInput): Promise<{ billCode: string; paymentUrl: string }> {
    if (!Number.isInteger(i.amountSen) || i.amountSen <= 0) throw new ToyyibPayError("bill amount must be positive sen");
    const data = await this.post("createBill", {
      userSecretKey: this.cfg.secretKey,
      categoryCode: this.cfg.categoryCode,
      billName: i.billName.slice(0, 30),
      billDescription: i.billDescription.slice(0, 100),
      billPriceSetting: "1",
      billPayorInfo: "0",
      billAmount: String(i.amountSen),
      billReturnUrl: i.returnUrl,
      billCallbackUrl: i.callbackUrl,
      billExternalReferenceNo: i.externalRef,
    });
    // Errors come back as HTTP 200 too: anything without a BillCode is a failure.
    const code = Array.isArray(data) ? (data[0] as { BillCode?: unknown } | undefined)?.BillCode : undefined;
    if (!isValidBillCode(code)) throw new ToyyibPayError("createBill returned no bill code");
    return { billCode: code, paymentUrl: this.paymentUrl(code) };
  }

  async getBillTransactions(billCode: string): Promise<ToyyibTransaction[]> {
    if (!isValidBillCode(billCode)) throw new ToyyibPayError("invalid bill code");
    const data = await this.post("getBillTransactions", { billCode, userSecretKey: this.cfg.secretKey });
    if (!Array.isArray(data)) throw new ToyyibPayError("getBillTransactions returned no list");
    return data as ToyyibTransaction[];
  }

  /** POSTs a form to {baseUrl}/index.php/api/{name} and parses the JSON answer (undefined if not JSON). */
  private async post(name: string, fields: Record<string, string>): Promise<unknown> {
    let res: Response;
    try {
      res = await this.fetchFn(`${this.cfg.baseUrl}/index.php/api/${name}`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams(fields).toString(),
        cache: "no-store",
      });
    } catch {
      throw new ToyyibPayError(`${name} request failed`);
    }
    if (!res.ok) throw new ToyyibPayError(`${name} failed with HTTP ${res.status}`);
    const text = await res.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return undefined;
    }
  }
}

/** "17.85" -> 1785; null for anything that is not a plain ringgit amount with at most 2 decimals. */
function ringgitToSen(v: unknown): number | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(v.trim());
  if (!m) return null;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/**
 * Whether ToyyibPay's own record shows the share paid: a transaction with status "1", our share id
 * as its external reference, and exactly the share's amount.
 */
export function isBillPaid(txs: ToyyibTransaction[], expect: { shareId: string; amountSen: number }): boolean {
  if (!Array.isArray(txs)) return false;
  return txs.some(
    (tx) =>
      typeof tx === "object" &&
      tx !== null &&
      tx.billpaymentStatus === "1" &&
      tx.billExternalReferenceNo === expect.shareId &&
      ringgitToSen(tx.billpaymentAmount) === expect.amountSen,
  );
}
