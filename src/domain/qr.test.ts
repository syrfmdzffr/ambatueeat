import { describe, expect, it } from "vitest";
import { QR_ALPHABET, isLocalOrigin, newQrToken, qrBaseUrl, tableQrUrl } from "./qr";

describe("QR URLs", () => {
  it("tableQrUrl prefers PUBLIC_BASE_URL and never needs the request", () => {
    const o = "http://localhost:3000";
    expect(qrBaseUrl("https://eat.example.my/", o)).toBe("https://eat.example.my");
    expect(qrBaseUrl("https://example.my/pos/?x=1#y", o)).toBe("https://example.my/pos");
    expect(qrBaseUrl(undefined, "https://demo.vercel.app")).toBe("https://demo.vercel.app");
    expect(qrBaseUrl("", "https://demo.vercel.app")).toBe("https://demo.vercel.app");
    expect(qrBaseUrl("not a url", o)).toBe(o);
    expect(qrBaseUrl("ftp://x", o)).toBe(o);
    expect(tableQrUrl("https://eat.example.my", "ab c/1")).toBe("https://eat.example.my/t/ab%20c%2F1");
  });

  it("isLocalOrigin", () => {
    expect(isLocalOrigin("http://localhost:3000")).toBe(true);
    expect(isLocalOrigin("http://127.0.0.1:3000")).toBe(true);
    expect(isLocalOrigin("http://[::1]:3000")).toBe(true);
    expect(isLocalOrigin("https://eat.example.my")).toBe(false);
    expect(isLocalOrigin("not a url")).toBe(false);
  });
});

describe("newQrToken", () => {
  it("uses the alphabet and rejects biased bytes", () => {
    // 31 letters: bytes >= 248 (256 - 256 % 31) would favour the first letters, so they are dropped.
    const stream = [255, 248, 0, 1, 2, 3, 4, 5, 6, 7, 8, 247, 40];
    let i = 0;
    const fake = (n: number) => Uint8Array.from({ length: n }, () => stream[i++ % stream.length]);
    const token = newQrToken(fake);
    expect(token).toBe("abcdefghj9");
    expect(token).toHaveLength(10);
    expect([...token].every((c) => QR_ALPHABET.includes(c))).toBe(true);

    const a = newQrToken();
    const b = newQrToken();
    expect(a).toHaveLength(10);
    expect([...a].every((c) => QR_ALPHABET.includes(c))).toBe(true);
    expect(a).not.toBe(b);
  });
});
