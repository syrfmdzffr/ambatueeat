import { describe, expect, it } from "vitest";
import { clientIp } from "./client-ip";

const req = (headers: Record<string, string>) => new Request("http://localhost/x", { headers });

describe("clientIp", () => {
  it("prefers x-real-ip, which the platform sets", () => {
    expect(clientIp(req({ "x-real-ip": " 203.0.113.7 ", "x-forwarded-for": "1.1.1.1, 203.0.113.7" }))).toBe(
      "203.0.113.7",
    );
  });

  it("otherwise takes the last X-Forwarded-For hop, not the client-supplied first one", () => {
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 203.0.113.8" }))).toBe("203.0.113.8");
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9, " }))).toBe("203.0.113.9");
  });

  it("a spoofed first entry cannot rotate buckets", () => {
    const a = clientIp(req({ "x-forwarded-for": "1.1.1.1, 198.51.100.1" }));
    const b = clientIp(req({ "x-forwarded-for": "2.2.2.2, 198.51.100.1" }));
    expect(a).toBe(b);
  });

  it("is 'unknown' with no proxy headers", () => {
    expect(clientIp(req({}))).toBe("unknown");
    expect(clientIp(req({ "x-real-ip": "  ", "x-forwarded-for": " , " }))).toBe("unknown");
  });
});
