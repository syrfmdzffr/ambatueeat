// @vitest-environment node
// Staff sign-in: login, me and logout against a temp SQLite PrismaStore, route modules called directly.
import bcrypt from "bcryptjs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/auth/password";
import { loginLimiter } from "@/auth/rate-limit";
import type { ServerStore } from "@/data/server-store";
import { createTestDatabases } from "@/test/sqlite-db";
import { TEST_SESSION_SECRET, staffCookie } from "@/test/staff-cookie";

const server = vi.hoisted(() => ({ store: null as ServerStore | null }));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/data/server-store", () => ({
  getServerStore: async () => {
    if (!server.store) throw new Error("no test store");
    return server.store;
  },
}));

import * as loginRoute from "./login/route";
import * as logoutRoute from "./logout/route";
import * as meRoute from "./me/route";
import * as statusRoute from "@/app/api/orders/[id]/status/route";
import { PrismaStore } from "@/data/prisma-store";

const PASSWORD = "correct horse";
const dbs = createTestDatabases("ambatueeat-auth-");
let hash = "";
let client: ReturnType<typeof dbs.freshClient>;
let store: PrismaStore;

beforeAll(async () => {
  await dbs.setup();
  hash = await hashPassword(PASSWORD, 4);
}, 60_000);
beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
  vi.stubEnv("DATABASE_URL", "file:./unused-by-tests.db");
  vi.stubEnv("SESSION_SECRET", TEST_SESSION_SECRET);
  loginLimiter.reset();
  client = dbs.freshClient();
  await client.employee.updateMany({ data: { passwordHash: hash } });
  store = new PrismaStore(client, { bus: { publish() {}, subscribe: () => () => {} } });
  server.store = store;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  server.store = null;
  await dbs.disconnectAll();
});
afterAll(() => dbs.cleanup());

function login(employeeId: unknown, password: unknown, headers: Record<string, string> = {}) {
  return loginRoute.POST(
    new Request("http://localhost/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ employeeId, password }),
    }),
  );
}

function me(cookie?: string) {
  return meRoute.GET(new Request("http://localhost/api/auth/me", { headers: cookie ? { cookie } : {} }));
}

/** The `name=value` part of a Set-Cookie header. */
const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];

const AINA = { id: "emp-aina", name: "Aina", role: "PartTime" };

describe("auth routes", () => {
  it("login sets an httpOnly signed cookie", async () => {
    const res = await login("emp-aina", PASSWORD);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ staff: AINA });
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^ae_staff=[^;]+;.*HttpOnly/i);
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Max-Age=43200");
    expect(setCookie).toContain("Path=/");
    expect(setCookie).not.toContain("Secure");
    expect(res.headers.get("cache-control")).toBe("no-store");

    const who = await me(cookieOf(res));
    expect(who.status).toBe(200);
    expect(await who.json()).toEqual({ staff: AINA });
    // The staff ID is matched ignoring case and surrounding space.
    expect((await login(" EMP-Aina ", PASSWORD)).status).toBe(200);
  });

  it("unknown id, no password and wrong password each run one bcrypt compare and answer the same", async () => {
    await client.employee.update({ where: { id: "emp-zahid" }, data: { passwordHash: null } });
    const compare = vi.spyOn(bcrypt, "compare");
    for (const [id, pw] of [
      ["emp-nobody", PASSWORD],
      ["emp-aina", "wrong horse"],
      ["emp-zahid", PASSWORD],
    ]) {
      compare.mockClear();
      const res = await login(id, pw);
      expect(res.status, id).toBe(401);
      expect(await res.json()).toEqual({ error: "INVALID_LOGIN" });
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(compare, id).toHaveBeenCalledTimes(1);
    }
  });

  it("answers 400 for malformed bodies", async () => {
    expect((await login(42, PASSWORD)).status).toBe(400);
    expect((await login("emp-aina", null)).status).toBe(400);
    const notJson = await loginRoute.POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{nope",
      }),
    );
    expect(notJson.status).toBe(400);
    const form = await loginRoute.POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "employeeId=emp-aina&password=correct+horse",
      }),
    );
    expect(form.status).toBe(400);
  });

  it("the sixth failed attempt is refused even with the right password", async () => {
    const ip = { "x-forwarded-for": "203.0.113.9" };
    for (let i = 0; i < 5; i++) expect((await login("emp-aina", "wrong horse", ip)).status).toBe(401);
    const compare = vi.spyOn(bcrypt, "compare");
    const refused = await login("emp-aina", PASSWORD, ip);
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ error: "RATE_LIMITED" });
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(refused.headers.get("set-cookie")).toBeNull();
    expect(compare).not.toHaveBeenCalled();
    // The limit is per ID: another ID from the same IP still signs in.
    expect((await login("emp-zahid", PASSWORD, ip)).status).toBe(200);

    // After the window, the right password works again.
    const later = Date.now() + 15 * 60_000 + 1000;
    vi.spyOn(Date, "now").mockReturnValue(later);
    expect((await login("emp-aina", PASSWORD, ip)).status).toBe(200);
  });

  it("parallel guesses are limited too: an attempt counts before its password is checked", async () => {
    const ip = { "x-forwarded-for": "203.0.113.10" };
    const statuses = (await Promise.all(Array.from({ length: 12 }, () => login("emp-aina", "wrong horse", ip)))).map(
      (r) => r.status,
    );
    expect(statuses.filter((s) => s === 401)).toHaveLength(5);
    expect(statuses.filter((s) => s === 429)).toHaveLength(7);
  });

  it("a successful sign-in does not count against the IP", async () => {
    const ip = { "x-forwarded-for": "203.0.113.11" };
    for (let i = 0; i < 25; i++) expect((await login("emp-aina", PASSWORD, ip)).status).toBe(200);
  });

  it("missing SESSION_SECRET fails closed", async () => {
    const good = await login("emp-asyraf", PASSWORD);
    const cookie = cookieOf(good);
    const order = (await store.listOrders({ statuses: ["New"] }))[0];

    for (const secret of [undefined, "s".repeat(31)]) {
      vi.stubEnv("SESSION_SECRET", secret);
      const res = await login("emp-asyraf", PASSWORD);
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({ error: "AUTH_NOT_CONFIGURED" });
      const who = await me(cookie);
      expect(who.status).toBe(503);
      expect(await who.json()).toEqual({ error: "AUTH_NOT_CONFIGURED" });
      const status = await statusRoute.POST(
        new Request(`http://localhost/api/orders/${order.id}/status`, {
          method: "POST",
          headers: { "Content-Type": "application/json", cookie },
          body: JSON.stringify({ status: "Cooking" }),
        }),
        { params: Promise.resolve({ id: order.id }) },
      );
      expect(status.status).toBe(401);
      expect(await status.json()).toEqual({ error: "UNAUTHENTICATED" });
      expect((await store.getOrder(order.id))?.status).toBe("New");
    }
  });

  it("a password reset signs the old cookie out", async () => {
    const cookie = cookieOf(await login("emp-aina", PASSWORD));
    expect((await me(cookie)).status).toBe(200);
    await store.setStaffPasswordHash("emp-aina", await hashPassword("new password", 4));
    const res = await me(cookie);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "UNAUTHENTICATED" });
    expect((await login("emp-aina", "new password")).status).toBe(200);
  });

  it("a deleted employee is signed out", async () => {
    const cookie = cookieOf(await login("emp-aina", PASSWORD));
    await store.deleteEmployee("emp-aina");
    expect((await me(cookie)).status).toBe(401);
  });

  it("a cookie of a deleted employee does not sign in a new one who gets the same ID", async () => {
    const pt = await store.createEmployee({ name: "Ali", role: "PartTime", type: "PartTime", hourlyRateSen: 1000 });
    await store.setStaffPasswordHash(pt.id, hash);
    const cookie = cookieOf(await login(pt.id, PASSWORD));
    expect((await me(cookie)).status).toBe(200);
    await store.deleteEmployee(pt.id);

    // A new Owner with the same name gets the same ID; the old Part-time cookie must not become theirs.
    const owner = await store.createEmployee({ name: "Ali", role: "Owner", type: "FullTime", hourlyRateSen: null });
    expect(owner.id).toBe(pt.id);
    await store.setStaffPasswordHash(owner.id, hash);
    expect((await me(cookie)).status).toBe(401);
    expect((await login(owner.id, PASSWORD)).status).toBe(200);
  });

  it("me refuses missing, foreign and expired cookies", async () => {
    expect((await me()).status).toBe(401);
    expect((await me(staffCookie("emp-aina", { secret: "x".repeat(48) }))).status).toBe(401);
    expect((await me(staffCookie("emp-aina", { nowSec: Math.floor(Date.now() / 1000) - 13 * 3600 }))).status).toBe(401);
    expect((await me(staffCookie("emp-aina", { epoch: 1 }))).status).toBe(401);
    expect((await me(`other=1; ${staffCookie("emp-aina")}`)).status).toBe(200);
  });

  it("logout clears the cookie", async () => {
    const res = await logoutRoute.POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/^ae_staff=;/);
    expect(setCookie).toContain("Max-Age=0");
    expect(setCookie).toMatch(/HttpOnly/i);
  });

  it("sets Secure on the cookie in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const res = await login("emp-aina", PASSWORD);
    expect(res.headers.get("set-cookie")).toContain("Secure");
  });

  it("demo mode has no auth API", async () => {
    vi.stubEnv("DATABASE_URL", undefined);
    const res = await login("emp-aina", PASSWORD);
    expect(res.status).toBe(404);
    expect((await me(staffCookie("emp-aina"))).status).toBe(404);
  });
});
