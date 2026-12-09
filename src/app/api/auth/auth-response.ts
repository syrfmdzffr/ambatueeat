// Server-only: error answers of the /api/auth routes, whose codes are not store errors.
export type AuthErrorCode = "AUTH_NOT_CONFIGURED" | "INVALID_LOGIN" | "RATE_LIMITED";

export function authError(code: AuthErrorCode, status: number, headers: Record<string, string> = {}): Response {
  return Response.json({ error: code }, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
