// Server-only: the real-mode DataStore used by the /api route handlers.
// Prisma (and the native SQLite driver) is loaded on first call, never at import time,
// so demo mode and `next build` without DATABASE_URL never touch it.
import type { BillShare, Employee } from "@/domain/types";
import type { DataStore } from "./store";

/**
 * Payment references kept next to a bill share. Server-only and implemented by PrismaStore alone:
 * the browser never sees a bill code, and it is not part of DataStore.
 */
export interface PaymentRefStore {
  getBillShare(shareId: string): Promise<(BillShare & { billCode: string | null }) | null>;
  /**
   * Saves the share's bill code unless it already has one, and returns the code the share now has
   * (the earlier one when another request saved first). NOT_FOUND for an unknown share. A bill code
   * belongs to one share (unique). A share with a bill code locks the split (setBillShares throws
   * SPLIT_LOCKED): this lock exists in real mode only, since BrowserStore has no bill codes.
   */
  setShareBillCode(shareId: string, billCode: string): Promise<string>;
  findShareByBillCode(billCode: string): Promise<BillShare | null>;
}

/** What staff sign-in needs: the employee, the stored bcrypt hash and the session epoch. */
export interface StaffCredentials {
  employee: Employee;
  /** Null until the Owner sets a password; the employee cannot sign in until then. */
  passwordHash: string | null;
  /** A session cookie carrying another epoch is signed out. */
  sessionEpoch: number;
}

/** Staff credentials. Server-only and implemented by PrismaStore alone (demo mode has no sign-in). */
export interface StaffAuthStore {
  /** Null for an unknown employee. */
  getStaffCredentials(employeeId: string): Promise<StaffCredentials | null>;
  /** Saves a bcrypt hash and bumps sessionEpoch (signs out every session of this employee). NOT_FOUND. */
  setStaffPasswordHash(employeeId: string, passwordHash: string): Promise<void>;
}

/**
 * Daily counters for the AI fallback. Server-only and implemented by PrismaStore alone: the AI runs
 * in real mode only, and the counts live in the database so every instance shares the caps.
 */
export interface AiUsageStore {
  /**
   * Atomically counts one call for `ipKey` and 'global' on `day` (a Malaysia YYYY-MM-DD) when both
   * are under their caps (`perIp`, `globalCap`); false, counting nothing, otherwise. Deletes rows
   * older than 2 days.
   */
  reserveAiCall(day: string, ipKey: string, perIp: number, globalCap: number): Promise<boolean>;
}

/** Session-to-table lookup for scoping the event stream. Server-only, implemented by PrismaStore. */
export interface SessionLookupStore {
  /** The table the session belongs to (open or closed), or null for an unknown session. */
  sessionTableId(sessionId: string): Promise<string | null>;
}

export type ServerStore = DataStore & PaymentRefStore & StaffAuthStore & AiUsageStore & SessionLookupStore;

const cache = globalThis as unknown as { __ambatueeatServerStore?: Promise<ServerStore> };

async function createServerStore(): Promise<ServerStore> {
  const [{ getPrisma }, { PrismaStore }] = await Promise.all([
    import("./prisma-client"),
    import("./prisma-store"),
  ]);
  return new PrismaStore(getPrisma());
}

/** A process-wide PrismaStore on DATABASE_URL. Call only from route handlers, in real mode. */
export function getServerStore(): Promise<ServerStore> {
  if (!cache.__ambatueeatServerStore) {
    const pending = createServerStore();
    cache.__ambatueeatServerStore = pending;
    // A failed start (e.g. missing DATABASE_URL) is retried on the next request.
    pending.catch(() => {
      if (cache.__ambatueeatServerStore === pending) delete cache.__ambatueeatServerStore;
    });
  }
  return cache.__ambatueeatServerStore;
}
