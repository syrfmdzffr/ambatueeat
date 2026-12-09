// @vitest-environment node
// POST /api/assistant: the AI fallback must stay bounded (demo, no key, rules-parsed, per-IP and
// global caps) and must never put an unvalidated id, model text or the key in its answer.
// The Claude caller is a fake: these tests never construct the Anthropic client or touch the network.
import Anthropic from "@anthropic-ai/sdk";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ServerStore } from "@/data/server-store";
import { dispatchApi } from "@/test/api-router";
import { createTestDatabases } from "@/test/sqlite-db";
import type { ClaudeCaller } from "./claude-server";

const server = vi.hoisted(() => ({ store: null as ServerStore | null }));
const fake = vi.hoisted(() => ({
  makeCaller: null as unknown as Mock<(apiKey: string) => ClaudeCaller>,
  pickItems: null as unknown as Mock<ClaudeCaller["pickItems"]>,
}));

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/data/server-store", () => ({
  getServerStore: async () => {
    if (!server.store) throw new Error("no test store");
    return server.store;
  },
}));
vi.mock("./claude-server", async (importOriginal) => {
  const real = await importOriginal<typeof import("./claude-server")>();
  return { ...real, createClaudeCaller: (apiKey: string) => fake.makeCaller(apiKey) };
});

import { PrismaStore } from "@/data/prisma-store";
import type { PrismaClient } from "@/generated/prisma/client";
import { AiRefusedError } from "./claude-server";

const dbs = createTestDatabases("ambatueeat-assistant-");
let prisma: PrismaClient;

beforeAll(() => dbs.setup(), 60_000);
beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_AMBATUEEAT_DEMO", undefined);
  vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);
  vi.stubEnv("DATABASE_URL", "file:./unused-by-tests.db");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("AI_DAILY_CAP", undefined);
  prisma = dbs.freshClient();
  server.store = new PrismaStore(prisma, { bus: { publish() {}, subscribe: () => () => {} } });
  fake.pickItems = vi.fn<ClaudeCaller["pickItems"]>(async () => ({ itemIds: ["item-nasi-lemak-ayam"] }));
  fake.makeCaller = vi.fn((): ClaudeCaller => ({ pickItems: fake.pickItems }));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  server.store = null;
  await dbs.disconnectAll();
});
afterAll(() => dbs.cleanup());

const UNPARSED = "something for a hot day";

function ask(query: unknown, opts: { ip?: string; type?: string; raw?: string } = {}): Promise<Response> {
  const headers: Record<string, string> = { "content-type": opts.type ?? "application/json" };
  if (opts.ip) headers["x-forwarded-for"] = opts.ip;
  return dispatchApi(
    new Request("http://localhost/api/assistant", {
      method: "POST",
      headers,
      body: opts.raw ?? JSON.stringify({ query }),
    }),
  );
}

async function usageRows() {
  return prisma.aiUsage.findMany({ orderBy: { key: "asc" } });
}
async function globalCount(): Promise<number> {
  return (await usageRows()).find((r) => r.key === "global")?.count ?? 0;
}

describe("POST /api/assistant", () => {
  it("demo mode or no key never creates the Anthropic client", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    expect((await ask(UNPARSED)).status).toBe(404);
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", undefined);

    vi.stubEnv("ANTHROPIC_API_KEY", undefined);
    const res = await ask(UNPARSED);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ source: "rules", reason: "unavailable" });
    vi.stubEnv("ANTHROPIC_API_KEY", "  ");
    expect(await (await ask(UNPARSED)).json()).toEqual({ source: "rules", reason: "unavailable" });

    expect(fake.makeCaller).not.toHaveBeenCalled();
    expect(await usageRows()).toEqual([]);
  });

  it("a query the rules fully parse never calls Claude", async () => {
    const res = await ask("spicy, under RM15, no beef");
    expect(await res.json()).toEqual({ source: "rules", reason: "parsed" });
    expect(fake.makeCaller).not.toHaveBeenCalled();
    expect(fake.pickItems).not.toHaveBeenCalled();
    expect(await usageRows()).toEqual([]);
  });

  it("answers with validated ids from Claude", async () => {
    const res = await ask(UNPARSED, { ip: "1.2.3.4" });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ source: "ai", itemIds: ["item-nasi-lemak-ayam"] });
    expect(fake.makeCaller).toHaveBeenCalledWith("test-key");
    expect(fake.pickItems).toHaveBeenCalledTimes(1);
    const [query, menu] = fake.pickItems.mock.calls[0];
    expect(query).toBe(UNPARSED);
    expect(menu.length).toBeGreaterThan(0);
    expect(menu[0]).not.toHaveProperty("descEn");
    const rows = await usageRows();
    expect(rows.map((r) => r.count)).toEqual([1, 1]);
    expect(rows.some((r) => r.key.includes("1.2.3.4"))).toBe(false);
  });

  it("refuses past 20 a day per IP and past the global cap without calling Claude", async () => {
    for (let n = 0; n < 20; n++) {
      expect(await (await ask(UNPARSED, { ip: "1.2.3.4" })).json()).toMatchObject({ source: "ai" });
    }
    // A spoofed first X-Forwarded-For entry does not open a new bucket: the last hop is the key.
    expect(await (await ask(UNPARSED, { ip: "10.0.0.1, 1.2.3.4" })).json()).toEqual({
      source: "rules",
      reason: "limited",
    });
    expect(fake.pickItems).toHaveBeenCalledTimes(20);
    // Another IP still gets through: the per-IP limit is per IP.
    expect(await (await ask(UNPARSED, { ip: "5.6.7.8" })).json()).toMatchObject({ source: "ai" });

    await prisma.aiUsage.deleteMany();
    fake.pickItems.mockClear();
    vi.stubEnv("AI_DAILY_CAP", "3");
    for (const ip of ["10.0.0.1", "10.0.0.2", "10.0.0.3"]) {
      expect(await (await ask(UNPARSED, { ip })).json()).toMatchObject({ source: "ai" });
    }
    expect(await (await ask(UNPARSED, { ip: "10.0.0.4" })).json()).toEqual({ source: "rules", reason: "limited" });
    expect(fake.pickItems).toHaveBeenCalledTimes(3);
  });

  it("refusal, max_tokens, timeout or bad JSON falls back to rules", async () => {
    const failures: (() => Promise<unknown>)[] = [
      async () => {
        throw new Anthropic.APIConnectionTimeoutError();
      },
      async () => {
        throw new AiRefusedError("refusal");
      },
      async () => {
        throw new AiRefusedError("max_tokens");
      },
      async () => {
        throw new Anthropic.AnthropicError("Failed to parse structured output as JSON");
      },
      async () => ({ itemIds: ["item-x"] }),
      async () => ({ itemIds: ["item-nasi-lemak-ayam", "item-x"] }),
      async () => "not an object",
    ];
    for (const [n, fail] of failures.entries()) {
      fake.pickItems.mockImplementationOnce(fail);
      expect(await (await ask(UNPARSED)).json()).toEqual({ source: "rules", reason: "error" });
      expect(await globalCount()).toBe(n + 1);
    }
    // The fallback log names the error class only: never the query or the key.
    const logged = JSON.stringify(vi.mocked(console.warn).mock.calls);
    expect(logged).not.toContain("test-key");
    expect(logged).not.toContain("hot day");
  });

  it("refuses a non-JSON body and out-of-range queries", async () => {
    expect((await ask(UNPARSED, { type: "text/plain" })).status).toBe(400);
    expect((await ask(UNPARSED, { type: "application/x-www-form-urlencoded" })).status).toBe(400);
    expect((await ask("")).status).toBe(400);
    expect((await ask("   ")).status).toBe(400);
    expect((await ask("x".repeat(121))).status).toBe(400);
    expect((await ask(42)).status).toBe(400);
    expect((await ask(UNPARSED, { raw: "{not json" })).status).toBe(400);
    // An oversized body is refused before it is parsed, padding or not.
    expect((await ask(UNPARSED, { raw: JSON.stringify({ query: UNPARSED, pad: "x".repeat(4000) }) })).status).toBe(400);
    expect(
      (
        await dispatchApi(
          new Request("http://localhost/api/assistant", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ query: UNPARSED, lang: "fr" }),
          }),
        )
      ).status,
    ).toBe(400);
    expect((await dispatchApi(new Request("http://localhost/api/assistant"))).status).toBe(405);
    expect(fake.makeCaller).not.toHaveBeenCalled();
    expect(await usageRows()).toEqual([]);
    // 120 characters is still accepted.
    expect((await ask(`${UNPARSED} ${"x".repeat(120 - UNPARSED.length - 1)}`)).status).toBe(200);
  });

  it("the response never contains model text or the key", async () => {
    fake.pickItems.mockImplementationOnce(async () => ({ itemIds: ["item-teh-tarik"] }));
    const ai = await (await ask(UNPARSED)).json();
    expect(JSON.stringify(ai)).not.toContain("test-key");
    expect(Object.keys(ai).sort()).toEqual(["itemIds", "source"]);

    // Anything beyond the id list (here, a note) rejects the answer, so no model text gets through.
    fake.pickItems.mockImplementationOnce(async () => ({ itemIds: ["item-teh-tarik"], note: "Try our teh!" }));
    const noted = await (await ask(UNPARSED)).json();
    expect(noted).toEqual({ source: "rules", reason: "error" });

    fake.pickItems.mockImplementationOnce(async () => {
      throw new Error("bad key test-key");
    });
    const err = await (await ask(UNPARSED)).json();
    expect(JSON.stringify(err)).not.toContain("test-key");
    expect(Object.keys(err).sort()).toEqual(["reason", "source"]);
  });
});
