// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createLoginLimiter, loginKeys } from "./rate-limit";

const WINDOW = 15 * 60_000;

function limiter() {
  const clock = { t: 1_000_000 };
  const l = createLoginLimiter(
    [
      { prefix: "id", max: 5, windowMs: WINDOW },
      { prefix: "ip", max: 20, windowMs: WINDOW },
    ],
    () => clock.t,
  );
  return { l, clock };
}

describe("login rate limit", () => {
  it("blocks after max failures within the window and frees after it", () => {
    const { l, clock } = limiter();
    const keys = ["id:emp-aina", "ip:1.2.3.4"];
    for (let i = 0; i < 4; i++) l.fail(keys);
    expect(l.retryAfterSec(keys)).toBe(0);
    l.fail(keys);
    expect(l.retryAfterSec(keys)).toBe(WINDOW / 1000);
    clock.t += 60_000;
    expect(l.retryAfterSec(keys)).toBe(WINDOW / 1000 - 60);
    clock.t += WINDOW - 60_000;
    expect(l.retryAfterSec(keys)).toBe(0);
    // A new window starts from zero.
    l.fail(keys);
    expect(l.retryAfterSec(keys)).toBe(0);
  });

  it("clear resets one key only", () => {
    const { l } = limiter();
    for (let i = 0; i < 5; i++) l.fail(["id:emp-aina", "id:emp-zahid"]);
    l.clear("id:emp-aina");
    expect(l.retryAfterSec(["id:emp-aina"])).toBe(0);
    expect(l.retryAfterSec(["id:emp-zahid"])).toBeGreaterThan(0);
  });

  it("either key over its limit blocks", () => {
    const { l } = limiter();
    for (let i = 0; i < 20; i++) l.fail([`id:emp-${i}`, "ip:1.2.3.4"]);
    expect(l.retryAfterSec(["id:emp-fresh", "ip:1.2.3.4"])).toBeGreaterThan(0);
    expect(l.retryAfterSec(["id:emp-fresh", "ip:5.6.7.8"])).toBe(0);
    for (let i = 0; i < 5; i++) l.fail(["id:emp-aina", `ip:10.0.0.${i}`]);
    expect(l.retryAfterSec(["id:emp-aina", "ip:9.9.9.9"])).toBeGreaterThan(0);
  });

  it("reserve counts the attempt up front and refuses once a key is over", () => {
    const { l } = limiter();
    const keys = ["id:emp-aina", "ip:1.2.3.4"];
    for (let i = 0; i < 5; i++) expect(l.reserve(keys)).toBe(0);
    expect(l.reserve(keys)).toBe(WINDOW / 1000);
    // A refused reservation is not counted: releasing the five frees the ID again.
    l.release(keys);
    expect(l.reserve(keys)).toBe(0);
  });

  it("release takes back one attempt and never goes below zero", () => {
    const { l } = limiter();
    const keys = ["ip:1.2.3.4"];
    for (let i = 0; i < 20; i++) l.reserve(keys);
    expect(l.retryAfterSec(keys)).toBeGreaterThan(0);
    l.release(keys);
    expect(l.retryAfterSec(keys)).toBe(0);
    l.release(["ip:9.9.9.9"]);
    expect(l.retryAfterSec(["ip:9.9.9.9"])).toBe(0);
  });

  it("loginKeys normalises the id and takes x-real-ip, else the last forwarded hop", () => {
    const req = (headers: Record<string, string>) => new Request("http://localhost/api/auth/login", { headers });
    // The first X-Forwarded-For entry is client-supplied: rotating it must not open a new bucket.
    expect(loginKeys(" Emp-Aina ", req({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" }))).toEqual([
      "id:emp-aina",
      "ip:10.0.0.1",
    ]);
    expect(loginKeys("emp-aina", req({ "x-real-ip": "203.0.113.5", "x-forwarded-for": "1.2.3.4" }))).toEqual([
      "id:emp-aina",
      "ip:203.0.113.5",
    ]);
    expect(loginKeys("emp-aina", req({}))).toEqual(["id:emp-aina", "ip:unknown"]);
    expect(loginKeys("emp-aina", req({ "x-forwarded-for": " , " }))).toEqual(["id:emp-aina", "ip:unknown"]);
  });
});
