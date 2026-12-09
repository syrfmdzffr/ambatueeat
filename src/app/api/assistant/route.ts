// POST /api/assistant { query: string (1-120 characters after trim), lang?: "en" | "bm" } -> AssistantAnswer
// Public and rate-limited: the optional Claude fallback for the menu search. Real mode only (demo
// answers 404). Only application/json is accepted, so a cross-site HTML form cannot spend the quota.
// The answer holds ids or a reason, never model-written text; it is never cached. Bodies over 2 KB
// are refused. The per-IP cap keys on clientIp (x-real-ip, else the last X-Forwarded-For hop).
import { answerMenuQuery, createClaudeCaller } from "@/assistant/claude-server";
import { errorResponse, handleApi, isJsonWriteOrNoBody, readBody, requireString } from "@/data/api-route";
import { StoreError } from "@/data/store";
import { MENU_QUERY_MAX } from "@/domain/menu-query";
import { clientIp } from "@/lib/client-ip";

/** Larger bodies are refused before parsing: a query is at most 120 characters. */
const MAX_BODY_BYTES = 2048;

export async function POST(request: Request): Promise<Response> {
  return handleApi(async (store) => {
    if (!(await isJsonWriteOrNoBody(request)) || request.headers.get("content-type") === null)
      return errorResponse("BAD_REQUEST");
    // Refuse an oversized body by its declared length, and again by what actually arrived
    // (a chunked request declares none).
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (!Number.isFinite(declared) || declared > MAX_BODY_BYTES) return errorResponse("BAD_REQUEST");
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return errorResponse("BAD_REQUEST");
    const body = await readBody(new Request(request.url, { method: "POST", body: raw }));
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
