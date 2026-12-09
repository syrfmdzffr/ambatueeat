// @vitest-environment node
import { describe, expect, it } from "vitest";
import { signSession, verifySession, type SessionClaims } from "./session-token";

const SECRET = "test-secret-0123456789-abcdefghijklmnopqrstuvwxy"; // 48 characters, made up for this test
const OTHER = "another-secret-9876543210-zyxwvutsrqponmlkjihgfe"; // 48 characters
const NOW = 1_800_000_000;
const claims: SessionClaims = { sub: "emp-aina", epoch: 0, iat: NOW, exp: NOW + 3600 };

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

describe("session tokens", () => {
  it("round-trips claims", () => {
    expect(SECRET).toHaveLength(48);
    expect(OTHER).toHaveLength(48);
    const token = signSession(claims, SECRET);
    expect(token.split(".")).toHaveLength(2);
    expect(verifySession(token, SECRET, NOW)).toEqual(claims);
    expect(verifySession(token, SECRET, NOW + 3599)).toEqual(claims);
  });

  it("tampered, foreign or expired tokens do not verify", () => {
    const token = signSession(claims, SECRET);
    const [payload, sig] = token.split(".");
    const flip = (s: string, i: number) => s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1);
    const bad = [
      `${b64({ ...claims, sub: "emp-asyraf" })}.${sig}`,
      `${payload}.${flip(sig, 0)}`,
      `${payload}.${flip(sig, sig.length - 1)}`,
      `${payload}.${flip(sig, 10)}`,
      signSession(claims, OTHER),
      `${payload}.${sig.slice(0, -4)}`,
      `${token}.${sig}`,
      `${token}.`,
      "",
      ".",
      "abc",
      `${payload}.`,
      `.${sig}`,
      signSession({ ...claims, exp: NOW }, SECRET),
      signSession({ ...claims, iat: NOW + 120 }, SECRET),
      signSession({ ...claims, epoch: 1.5 }, SECRET),
      signSession({ ...claims, sub: "" }, SECRET),
      signSession({ ...claims, sub: 7 } as unknown as SessionClaims, SECRET),
      signSession({ sub: "emp-aina", epoch: 0, iat: NOW } as unknown as SessionClaims, SECRET),
    ];
    for (const t of bad) expect(verifySession(t, SECRET, NOW), t).toBeNull();
    // A payload that is not JSON, signed properly, is refused too.
    expect(verifySession(`not-json.${signSession(claims, SECRET).split(".")[1]}`, SECRET, NOW)).toBeNull();
    // An expired token stays expired.
    expect(verifySession(token, SECRET, NOW + 3600)).toBeNull();
    // A small clock skew is allowed.
    expect(verifySession(signSession({ ...claims, iat: NOW + 60 }, SECRET), SECRET, NOW)).not.toBeNull();
  });
});
