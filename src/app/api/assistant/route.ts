// POST /api/assistant { query: string (1-120 characters after trim), lang?: "en" | "bm" } -> AssistantAnswer
// Public and rate-limited: the optional Claude fallback for the menu search. Real mode only (demo
// answers 404). Only application/json is accepted, so a cross-site HTML form cannot spend the quota.
// The answer holds ids or a reason, never model-written text; it is never cached.
import { answerMenuQuery, createClaudeCaller } from "@/assistant/claude-server";
import { errorResponse, handleApi, isJsonWriteOrNoBody, readBody, requireString } from "@/data/api-route";
import { StoreError } from "@/data/store";
import { MENU_QUERY_MAX } from "@/domain/menu-query";

/** The client IP as the proxy reports it. Spoofable, which only dodges the per-IP limit, never the global cap. */
function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(request: Request): Promise<Response> {
  return handleApi(async (store) => {
    if (!(await isJsonWriteOrNoBody(request)) || request.headers.get("content-type") === null)
      return errorResponse("BAD_REQUEST");
    const body = await readBody(request);
    const query = requireString(body, "query").trim();
    if (query.length < 1 || query.length > MENU_QUERY_MAX)
      throw new StoreError("BAD_REQUEST", `query must be 1-${MENU_QUERY_MAX} characters`);
    if (body.lang !== undefined && body.lang !== "en" && body.lang !== "bm")
      throw new StoreError("BAD_REQUEST", "lang must be en or bm");
    return answerMenuQuery({
      query,
      ip: clientIp(request),
      now: new Date(),
      store,
      env: process.env,
      makeCaller: createClaudeCaller,
    });
  });
}
