// Server-only: who is signed in. The cookie names the employee and an epoch; the database decides
// the role, so a role change, a deletion or a password reset (which bumps the epoch) applies at once.
import type { StaffAuthStore } from "@/data/server-store";
import type { Role } from "@/domain/types";
import { SESSION_COOKIE, SESSION_TTL_SEC, verifySession } from "./session-token";

/** The signed-in staff member, as the API and the client see them. */
export interface StaffMember {
  id: string;
  name: string;
  role: Role;
}

/** One cookie's value from the request's Cookie header, or null. */
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

/**
 * The staff member the request's session cookie names, or null when: there is no secret (staff
 * sign-in is off), no cookie, the token does not verify, the employee is gone, or the epoch differs.
 */
export async function readStaff(
  request: Request,
  store: StaffAuthStore,
  secret: string | null,
  now: Date,
): Promise<StaffMember | null> {
  if (secret === null) return null;
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const claims = verifySession(token, secret, Math.floor(now.getTime() / 1000));
  if (!claims) return null;
  const creds = await store.getStaffCredentials(claims.sub);
  if (!creds || creds.sessionEpoch !== claims.epoch) return null;
  const { id, name, role } = creds.employee;
  return { id, name, role };
}

function cookieAttributes(maxAge: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`;
}

/** The Set-Cookie value for a new session. */
export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; ${cookieAttributes(SESSION_TTL_SEC)}`;
}

/** The Set-Cookie value that removes the session cookie. */
export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; ${cookieAttributes(0)}`;
}
