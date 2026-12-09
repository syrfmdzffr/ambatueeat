// Server-only: creates Prisma clients for real mode. Never import this from client components.
// Nothing here opens a database at import time; getPrisma() connects on first use.
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "@/generated/prisma/client";

/** A new client on the given SQLite URL, e.g. "file:./dev.db". */
export function createPrismaClient(url: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
}

const cache = globalThis as unknown as { __ambatueeatPrisma?: PrismaClient };

/**
 * The app's shared client, built from DATABASE_URL. Cached on globalThis so
 * dev-server hot reloads reuse one connection instead of opening a new one each time.
 */
export function getPrisma(): PrismaClient {
  if (cache.__ambatueeatPrisma) return cache.__ambatueeatPrisma;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set; real mode needs a database (demo mode does not).");
  const client = createPrismaClient(url);
  if (process.env.NODE_ENV !== "production") cache.__ambatueeatPrisma = client;
  return client;
}
