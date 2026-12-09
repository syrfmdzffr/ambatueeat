// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ToyyibPayApi, ToyyibPayError, isBillPaid, type ToyyibPayConfig, type ToyyibTransaction } from "./toyyibpay";
import { toyyibPayConfigFromEnv } from "./toyyibpay-server";

const SECRET = "test-secret-not-real-123";
const cfg: ToyyibPayConfig = {
  baseUrl: "https://dev.toyyibpay.com",
  secretKey: SECRET,
  categoryCode: "cat-test",
  publicBaseUrl: "https://eat.example.test",
};

interface Recorded {
  url: string;
  method: string | undefined;
  form: URLSearchParams;
}

/** A fetch that records each request's form body and answers with `answer`. */
function fakeFetch(answer: () => Response) {
  const calls: Recorded[] = [];
  const fn = (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method, form: new URLSearchParams(String(init?.body ?? "")) });
    return answer();
  }) as typeof fetch;
  return { fn, calls };
}

const bill = {
  amountSen: 1785,
  billName: "AmbatueEat A-041",
  billDescription: "Bill share for order A-041",
  externalRef: "share-1",
  returnUrl: "https://eat.example.test/t/tok/bill?share=share-1",
  callbackUrl: "https://eat.example.test/api/payments/toyyibpay/callback",
};

describe("ToyyibPayApi.createBill", () => {
  it("createBill posts the expected form", async () => {
    const f = fakeFetch(() => Response.json([{ BillCode: "abc123" }]));
    const api = new ToyyibPayApi(cfg, f.fn);
    const result = await api.createBill(bill);
    expect(result).toEqual({ billCode: "abc123", paymentUrl: "https://dev.toyyibpay.com/abc123" });
    expect(f.calls).toHaveLength(1);
    const [call] = f.calls;
    expect(call.url).toBe("https://dev.toyyibpay.com/index.php/api/createBill");
    expect(call.method).toBe("POST");
    expect(call.url).not.toContain(SECRET);
    expect(call.form.get("userSecretKey")).toBe(SECRET);
    expect(call.form.get("categoryCode")).toBe("cat-test");
    expect(call.form.get("billAmount")).toBe("1785");
    expect(call.form.get("billExternalReferenceNo")).toBe("share-1");
    expect(call.form.get("billPriceSetting")).toBe("1");
    expect(call.form.get("billPayorInfo")).toBe("0");
    expect(call.form.get("billName")).toBe("AmbatueEat A-041");
    expect(call.form.get("billReturnUrl")).toBe(bill.returnUrl);
    expect(call.form.get("billCallbackUrl")).toBe(bill.callbackUrl);
  });

  it("keeps billName within 30 and billDescription within 100 characters", async () => {
    const f = fakeFetch(() => Response.json([{ BillCode: "abc123" }]));
    await new ToyyibPayApi(cfg, f.fn).createBill({ ...bill, billName: "n".repeat(40), billDescription: "d".repeat(150) });
    expect(f.calls[0].form.get("billName")).toHaveLength(30);
    expect(f.calls[0].form.get("billDescription")).toHaveLength(100);
  });

  it("createBill throws ToyyibPayError on [KEY-DID-NOT-EXIST] and on {status:'error'}", async () => {
    const answers = [
      () => new Response("[KEY-DID-NOT-EXIST]", { status: 200 }),
      () => Response.json({ status: "error", msg: "bad category" }),
      () => Response.json([{}]),
      () => Response.json([{ BillCode: "../evil" }]),
      () => new Response("down", { status: 503 }),
    ];
    for (const answer of answers) {
      const api = new ToyyibPayApi(cfg, fakeFetch(answer).fn);
      await expect(api.createBill(bill)).rejects.toBeInstanceOf(ToyyibPayError);
    }
  });

  it("never puts the secret in an error message", async () => {
    const api = new ToyyibPayApi(cfg, fakeFetch(() => new Response(`echo ${SECRET}`)).fn);
    const err = await api.createBill(bill).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ToyyibPayError);
    expect((err as Error).message).not.toContain(SECRET);
  });
});

describe("ToyyibPayApi.getBillTransactions", () => {
  it("posts the bill code and secret and returns the transactions", async () => {
    const txs = [{ billpaymentStatus: "1", billpaymentAmount: "17.85", billExternalReferenceNo: "share-1" }];
    const f = fakeFetch(() => Response.json(txs));
    const result = await new ToyyibPayApi(cfg, f.fn).getBillTransactions("abc123");
    expect(result).toEqual(txs);
    const [call] = f.calls;
    expect(call.url).toBe("https://dev.toyyibpay.com/index.php/api/getBillTransactions");
    expect(call.method).toBe("POST");
    expect(call.url).not.toContain(SECRET);
    expect(call.form.get("billCode")).toBe("abc123");
    expect(call.form.get("userSecretKey")).toBe(SECRET);
  });

  it("throws ToyyibPayError on a body that is not a list", async () => {
    const api = new ToyyibPayApi(cfg, fakeFetch(() => new Response("[KEY-DID-NOT-EXIST]")).fn);
    await expect(api.getBillTransactions("abc123")).rejects.toBeInstanceOf(ToyyibPayError);
  });
});

describe("isBillPaid", () => {
  const expect1785 = { shareId: "share-1", amountSen: 1785 };
  const tx = (over: Partial<ToyyibTransaction>): ToyyibTransaction => ({
    billpaymentStatus: "1",
    billpaymentAmount: "17.85",
    billExternalReferenceNo: "share-1",
    ...over,
  });

  it("is true only for status '1' with a matching ref and amount", () => {
    expect(isBillPaid([tx({})], expect1785)).toBe(true);
    expect(isBillPaid([tx({ billpaymentStatus: "3" }), tx({})], expect1785)).toBe(true);
    expect(isBillPaid([tx({ billpaymentAmount: "17.8" })], { shareId: "share-1", amountSen: 1780 })).toBe(true);
  });

  it("is false for other statuses, another ref, another amount, [] and missing fields", () => {
    expect(isBillPaid([tx({ billpaymentStatus: "2" })], expect1785)).toBe(false);
    expect(isBillPaid([tx({ billpaymentStatus: "3" })], expect1785)).toBe(false);
    expect(isBillPaid([tx({ billExternalReferenceNo: "share-2" })], expect1785)).toBe(false);
    expect(isBillPaid([tx({ billpaymentAmount: "17.84" })], expect1785)).toBe(false);
    expect(isBillPaid([tx({ billpaymentAmount: "1785" })], expect1785)).toBe(false);
    expect(isBillPaid([tx({ billpaymentAmount: "abc" })], expect1785)).toBe(false);
    expect(isBillPaid([], expect1785)).toBe(false);
    expect(isBillPaid([{} as ToyyibTransaction], expect1785)).toBe(false);
    expect(isBillPaid([{ billpaymentStatus: "1" } as ToyyibTransaction], expect1785)).toBe(false);
    expect(isBillPaid([null as unknown as ToyyibTransaction], expect1785)).toBe(false);
  });
});

describe("toyyibPayConfigFromEnv", () => {
  const full = {
    TOYYIBPAY_SECRET_KEY: SECRET,
    TOYYIBPAY_CATEGORY_CODE: "cat-test",
    PUBLIC_BASE_URL: "https://eat.example.test/",
  };

  it("reads the config, defaulting the base URL to the sandbox", () => {
    expect(toyyibPayConfigFromEnv(full)).toEqual({
      baseUrl: "https://dev.toyyibpay.com",
      secretKey: SECRET,
      categoryCode: "cat-test",
      publicBaseUrl: "https://eat.example.test",
    });
    expect(toyyibPayConfigFromEnv({ ...full, TOYYIBPAY_BASE_URL: "https://toyyibpay.com/" }).baseUrl).toBe(
      "https://toyyibpay.com",
    );
  });

  it("toyyibPayConfigFromEnv names the missing variable", () => {
    for (const name of Object.keys(full) as (keyof typeof full)[]) {
      const env = { ...full, [name]: " " };
      let err: unknown;
      try {
        toyyibPayConfigFromEnv(env);
      } catch (e) {
        err = e;
      }
      expect(err, name).toBeInstanceOf(ToyyibPayError);
      expect((err as Error).message).toContain(name);
      expect((err as Error).message).not.toContain(SECRET);
    }
  });

  it("refuses a PUBLIC_BASE_URL that is not http(s), without echoing the secret", () => {
    expect(() => toyyibPayConfigFromEnv({ ...full, PUBLIC_BASE_URL: "javascript:alert(1)" })).toThrow(
      /PUBLIC_BASE_URL/,
    );
    try {
      toyyibPayConfigFromEnv({ ...full, TOYYIBPAY_BASE_URL: "not a url" });
    } catch (e) {
      expect((e as Error).message).toContain("TOYYIBPAY_BASE_URL");
      expect((e as Error).message).not.toContain(SECRET);
    }
  });
});
