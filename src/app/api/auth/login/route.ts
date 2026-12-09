// POST /api/auth/login { employeeId, password } -> 200 { staff } with the session cookie.
// 401 { error: "INVALID_LOGIN" } for an unknown ID, a wrong password or an employee with no
// password alike (one bcrypt compare each); 429 RATE_LIMITED with Retry-After once the ID or the IP
// is over its limit, without looking at the password; 503 AUTH_NOT_CONFIGURED without SESSION_SECRET.
import { connection } from "next/server";
import { checkPassword } from "@/auth/password";
import { loginKeys, loginLimiter, normalizeStaffId } from "@/auth/rate-limit";
import { SESSION_TTL_SEC, signSession } from "@/auth/session-token";
import { sessionCookie, type StaffMember } from "@/auth/staff-session";
import { errorResponse, isJsonWriteOrNoBody, readBody, requireString } from "@/data/api-route";
import { getServerStore } from "@/data/server-store";
import { StoreError } from "@/data/store";
import { isDemoMode, sessionSecret } from "@/lib/env";
import { authError } from "../auth-response";

/** Longer passwords are refused outright (bcrypt reads 72 bytes; this only bounds the work). */
const PASSWORD_MAX_CHARS = 1024;

export async function POST(request: Request): Promise<Response> {
  await connection();
  if (isDemoMode()) return errorResponse("NOT_FOUND");
  const secret = sessionSecret();
  if (secret === null) return authError("AUTH_NOT_CONFIGURED", 503);
  if (!(await isJsonWriteOrNoBody(request))) return errorResponse("BAD_REQUEST");

  let employeeId: string;
  let password: string;
  try {
    const body = await readBody(request);
    employeeId = requireString(body, "employeeId");
    password = requireString(body, "password");
  } catch (e) {
    if (e instanceof StoreError) return errorResponse(e.code);
    throw e;
  }
  if (password.length > PASSWORD_MAX_CHARS) return errorResponse("BAD_REQUEST");

  const keys = loginKeys(employeeId, request);
  // Counts this attempt now, before the slow bcrypt compare, so a burst of parallel guesses is
  // limited like a sequence of them. A success or an internal error takes it back.
  const wait = loginLimiter.reserve(keys);
  if (wait > 0) return authError("RATE_LIMITED", 429, { "Retry-After": String(wait) });

  try {
    const store = await getServerStore();
    const creds = await store.getStaffCredentials(normalizeStaffId(employeeId));
    // Exactly one bcrypt compare whatever the case, so timing does not reveal which IDs exist.
    const ok = await checkPassword(password, creds?.passwordHash ?? null);
    if (!creds || !ok) return authError("INVALID_LOGIN", 401);
    loginLimiter.clear(keys[0]);
    loginLimiter.release(keys.slice(1));
    const iat = Math.floor(Date.now() / 1000);
    const token = signSession({ sub: creds.employee.id, epoch: creds.sessionEpoch, iat, exp: iat + SESSION_TTL_SEC }, secret);
    const { id, name, role } = creds.employee;
    const staff: StaffMember = { id, name, role };
    return Response.json(
      { staff },
      { headers: { "Cache-Control": "no-store", "Set-Cookie": sessionCookie(token) } },
    );
  } catch (e) {
    loginLimiter.release(keys);
    console.error("[api] login failed", e);
    return errorResponse("INTERNAL");
  }
}
