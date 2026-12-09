// GET /api/auth/me -> 200 { staff }, 401 { error: "UNAUTHENTICATED" }, or 503 AUTH_NOT_CONFIGURED
// without SESSION_SECRET. The employee is re-read from the database.
import { connection } from "next/server";
import { readStaff } from "@/auth/staff-session";
import { errorResponse } from "@/data/api-route";
import { getServerStore } from "@/data/server-store";
import { isDemoMode, sessionSecret } from "@/lib/env";
import { authError } from "../auth-response";

export async function GET(request: Request): Promise<Response> {
  await connection();
  if (isDemoMode()) return errorResponse("NOT_FOUND");
  const secret = sessionSecret();
  if (secret === null) return authError("AUTH_NOT_CONFIGURED", 503);
  try {
    const staff = await readStaff(request, await getServerStore(), secret, new Date());
    if (!staff) return errorResponse("UNAUTHENTICATED");
    return Response.json({ staff }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api] me failed", e);
    return errorResponse("INTERNAL");
  }
}
