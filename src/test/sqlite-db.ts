// Test helper: seeded SQLite databases for PrismaStore-backed tests (node environment only).
// The schema is pushed and seeded once into a template file; each fresh client gets its own copy.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createPrismaClient } from "@/data/prisma-client";
import { seedDatabase } from "@/data/prisma-store";
import type { PrismaClient } from "@/generated/prisma/client";

const root = path.resolve(__dirname, "../..");

function pushSchema(file: string): void {
  execFileSync(process.execPath, [path.join(root, "node_modules/prisma/build/index.js"), "db", "push"], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: `file:${file}` },
    stdio: "pipe",
  });
}

export interface TestDatabases {
  /** Pushes the schema and seeds the template. Call in beforeAll (allow ~60s). */
  setup(): Promise<void>;
  /** A client on a fresh copy of the seeded template database. */
  freshClient(): PrismaClient;
  /** A fresh copy of the seeded template, as a `file:` URL, for opening several clients on one file. */
  freshUrl(): string;
  /** Another client on `url` (from freshUrl), disconnected by disconnectAll. */
  clientOn(url: string): PrismaClient;
  /** Disconnects every client handed out so far. Call in afterEach. */
  disconnectAll(): Promise<void>;
  /** Removes the temp directory. Call in afterAll. */
  cleanup(): void;
}

export function createTestDatabases(prefix = "ambatueeat-db-"): TestDatabases {
  let dir = "";
  let template = "";
  let caseNo = 0;
  const open: PrismaClient[] = [];

  return {
    async setup() {
      dir = mkdtempSync(path.join(tmpdir(), prefix));
      template = path.join(dir, "template.db");
      pushSchema(template);
      const prisma = createPrismaClient(`file:${template}`);
      try {
        await seedDatabase(prisma, new Date());
      } finally {
        await prisma.$disconnect();
      }
    },
    freshClient() {
      return this.clientOn(this.freshUrl());
    },
    freshUrl() {
      const file = path.join(dir, `case-${++caseNo}.db`);
      copyFileSync(template, file);
      return `file:${file}`;
    },
    clientOn(url: string) {
      const prisma = createPrismaClient(url);
      open.push(prisma);
      return prisma;
    },
    async disconnectAll() {
      await Promise.all(open.splice(0).map((p) => p.$disconnect()));
    },
    cleanup() {
      if (dir) rmSync(dir, { recursive: true, force: true });
    },
  };
}
