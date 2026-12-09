// POST /api/auth/logout -> 200 { ok: true } and clears the session cookie. Needs no session.
// A copy of the cookie kept elsewhere stays valid until it expires or a password reset bumps the epoch.
import { connection } from "next/server";
import { clearedSessionCookie } from "@/auth/staff-session";
import { errorResponse } from "@/data/api-route";
import { isDemoMode } from "@/lib/env";

export async function POST(): Promise<Response> {
  await connection();
  if (isDemoMode()) return errorResponse("NOT_FOUND");
  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store", "Set-Cookie": clearedSessionCookie() } },
  );
}
