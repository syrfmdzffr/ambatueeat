// Browser helpers for the staff routes that are not part of DataStore: sign-in, sign-out, who is
// signed in, and the Owner's "Set password". The session cookie is httpOnly, so the browser sends it
// with same-origin requests and this code never sees it.
import { apiRequest } from "@/data/http-store";
import type { StaffMember } from "./staff-session";

export type { StaffMember };

export type SignInResult =
  | { ok: true; staff: StaffMember }
  | { ok: false; reason: "invalid" | "rateLimited" | "notConfigured" | "error" };

export type MeResult = { staff: StaffMember } | { staff: null; reason: "signedOut" | "notConfigured" | "error" };

function isStaffMember(v: unknown): v is StaffMember {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.id === "string" &&
    typeof s.name === "string" &&
    (s.role === "Owner" || s.role === "FullTime" || s.role === "PartTime")
  );
}

async function staffOf(res: Response): Promise<StaffMember | null> {
  try {
    const body: unknown = await res.json();
    const staff = typeof body === "object" && body !== null ? (body as { staff?: unknown }).staff : undefined;
    return isStaffMember(staff) ? staff : null;
  } catch {
    return null;
  }
}

/** Who the session cookie names: 401 is signed out, 503 is sign-in not configured (no SESSION_SECRET). */
export async function fetchMe(): Promise<MeResult> {
  try {
    const res = await fetch("/api/auth/me", {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      cache: "no-store",
    });
    if (res.status === 401) return { staff: null, reason: "signedOut" };
    if (res.status === 503) return { staff: null, reason: "notConfigured" };
    if (!res.ok) return { staff: null, reason: "error" };
    const staff = await staffOf(res);
    return staff ? { staff } : { staff: null, reason: "error" };
  } catch {
    return { staff: null, reason: "error" };
  }
}

/** Signs in; on success the response has set the session cookie. */
export async function signIn(employeeId: string, password: string): Promise<SignInResult> {
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ employeeId, password }),
      credentials: "same-origin",
      cache: "no-store",
    });
    if (res.status === 401) return { ok: false, reason: "invalid" };
    if (res.status === 429) return { ok: false, reason: "rateLimited" };
    if (res.status === 503) return { ok: false, reason: "notConfigured" };
    if (!res.ok) return { ok: false, reason: "error" };
    const staff = await staffOf(res);
    return staff ? { ok: true, staff } : { ok: false, reason: "error" };
  } catch {
    return { ok: false, reason: "error" };
  }
}

/** Clears the session cookie. Never throws: the caller shows the sign-in form either way. */
export async function signOut(): Promise<void> {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    // Offline: the cookie stays until it expires; the UI still treats the user as signed out.
  }
}

/** Owner only: sets an employee's password and signs them out everywhere. Throws StoreError. */
export async function setStaffPassword(employeeId: string, password: string): Promise<void> {
  await apiRequest("PUT", `/api/staff/${encodeURIComponent(employeeId)}/password`, { password });
}
