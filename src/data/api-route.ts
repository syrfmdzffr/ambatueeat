// Server-only helpers shared by the /api route handlers.
// Every handler goes through handleApi (diner routes) or handleStaffApi (everything staff use):
// always dynamic (connection()), refused in demo mode, and StoreError mapped to JSON
// `{ error: code }` with the status from errorResponse.
import { connection } from "next/server";
import { readStaff, type StaffMember } from "@/auth/staff-session";
import { MAX_QTY, isValidQty, isValidRemarks, normalizeDisplayName } from "@/domain/limits";
import { can, type Permission } from "@/domain/permissions";
import type { OrderStatus, SplitMethod } from "@/domain/types";
import { isDemoMode, sessionSecret } from "@/lib/env";
import { getServerStore, type ServerStore } from "./server-store";
import { StoreError, type StoreErrorCode } from "./store";

const ORDER_STATUSES: readonly OrderStatus[] = [
  "PendingPayment",
  "New",
  "Cooking",
  "Ready",
  "Served",
  "Cancelled",
];

const SPLIT_METHODS: readonly SplitMethod[] = ["byItem", "equal", "onePays"];

const ERROR_STATUS: Partial<Record<StoreErrorCode | "INTERNAL", number>> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  IN_USE: 409,
  DUPLICATE: 409,
  TABLE_OCCUPIED: 409,
  LAST_OWNER: 409,
  INTERNAL: 500,
};

/** `{ error: code }`: 401, 403, 404, 409 (IN_USE, DUPLICATE, TABLE_OCCUPIED, LAST_OWNER), 500, otherwise 400. */
export function errorResponse(code: StoreErrorCode | "INTERNAL"): Response {
  return Response.json({ error: code }, { status: ERROR_STATUS[code] ?? 400, headers: { "Cache-Control": "no-store" } });
}

/** Runs `run` and answers with its result (see handleApi), mapping StoreError to its error response. */
async function respond(run: () => Promise<unknown>): Promise<Response> {
  try {
    const result = await run();
    if (result instanceof Response) return result;
    return Response.json(result === undefined ? { ok: true } : result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    if (e instanceof StoreError) return errorResponse(e.code);
    console.error("[api] unexpected error", e);
    return errorResponse("INTERNAL");
  }
}

/**
 * Runs one API call against the server store and answers with its result as JSON.
 * `run` may return undefined for writes with no result; that answers `{ ok: true }`.
 * A Response returned by `run` is sent as it is (for routes that answer non-JSON, like callbacks).
 * For the public diner routes only: anything staff use goes through handleStaffApi.
 */
export async function handleApi(run: (store: ServerStore) => Promise<unknown>): Promise<Response> {
  await connection();
  // Demo mode keeps all data in the browser; the API does not exist there.
  if (isDemoMode()) return errorResponse("NOT_FOUND");
  return respond(async () => run(await getServerStore()));
}

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF second line (after SameSite=Lax): a write with a body must say application/json, which a
 * plain cross-site HTML form cannot send without a CORS preflight. A write with no body passes.
 */
export function isJsonWriteOrNoBody(request: Request): boolean {
  if (!WRITE_METHODS.has(request.method.toUpperCase())) return true;
  const type = request.headers.get("content-type");
  if (type === null) return request.body === null;
  return type.split(";")[0].trim().toLowerCase() === "application/json";
}

/**
 * Like handleApi (demo mode answers 404), for routes that need a signed-in staff member holding
 * `permission`. A write whose body is not application/json answers 400 BAD_REQUEST; no valid
 * session (or no SESSION_SECRET) 401 UNAUTHENTICATED; a role without the permission 403 FORBIDDEN.
 * The employee is re-read from the database on every call. `run` is never called on refusal.
 */
export async function handleStaffApi(
  request: Request,
  permission: Permission,
  run: (store: ServerStore, staff: StaffMember) => Promise<unknown>,
): Promise<Response> {
  await connection();
  if (isDemoMode()) return errorResponse("NOT_FOUND");
  if (!isJsonWriteOrNoBody(request)) return errorResponse("BAD_REQUEST");
  return respond(async () => {
    const store = await getServerStore();
    const staff = await readStaff(request, store, sessionSecret(), new Date());
    if (!staff) throw new StoreError("UNAUTHENTICATED");
    if (!can(staff.role, permission)) throw new StoreError("FORBIDDEN", `${staff.role} lacks ${permission}`);
    return run(store, staff);
  });
}

const badRequest = (msg: string) => new StoreError("BAD_REQUEST", msg);

/** The request body as a JSON object; anything else is BAD_REQUEST. */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest("body is not JSON");
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw badRequest("body is not an object");
  return body as Record<string, unknown>;
}

/**
 * A required string field. Only the type is checked here: business rules (unknown ids)
 * stay in the stores, so both modes behave the same. Input bounds are checked both here
 * and in the stores, with the shared rules in src/domain/limits.ts.
 */
export function requireString(body: Record<string, unknown>, key: string): string {
  const v = body[key];
  if (typeof v !== "string") throw badRequest(`${key} must be a string`);
  return v;
}

/** An optional string field: undefined when absent or null. */
export function optionalString(body: Record<string, unknown>, key: string): string | undefined {
  const v = body[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") throw badRequest(`${key} must be a string`);
  return v;
}

/** A required whole number from 0 to MAX_QTY. */
export function requireQty(body: Record<string, unknown>, key: string): number {
  const v = body[key];
  if (!isValidQty(v)) throw badRequest(`${key} must be a whole number from 0 to ${MAX_QTY}`);
  return v;
}

/** Optional remarks within MAX_REMARKS characters. */
export function optionalRemarks(body: Record<string, unknown>, key: string): string | undefined {
  const v = optionalString(body, key);
  if (!isValidRemarks(v)) throw badRequest(`${key} is too long`);
  return v;
}

/** A required display name: trimmed, 1 to MAX_DISPLAY_NAME characters. */
export function requireDisplayName(body: Record<string, unknown>, key: string): string {
  const name = normalizeDisplayName(requireString(body, key));
  if (name === null) throw badRequest(`${key} must be 1-40 characters`);
  return name;
}

/** A required boolean field. */
export function requireBoolean(body: Record<string, unknown>, key: string): boolean {
  const v = body[key];
  if (typeof v !== "boolean") throw badRequest(`${key} must be a boolean`);
  return v;
}

export function parseOrderStatus(v: unknown): OrderStatus {
  if (typeof v !== "string" || !(ORDER_STATUSES as readonly string[]).includes(v))
    throw badRequest(`unknown order status ${String(v)}`);
  return v as OrderStatus;
}

export function parseSplitMethod(v: unknown): SplitMethod {
  if (typeof v !== "string" || !(SPLIT_METHODS as readonly string[]).includes(v))
    throw badRequest(`unknown split method ${String(v)}`);
  return v as SplitMethod;
}

/** An optional ISO timestamp query value (`since`, or `until` with key "until"). */
export function parseSince(v: string | null, key = "since"): string | undefined {
  if (v === null || v === "") return undefined;
  if (Number.isNaN(Date.parse(v))) throw badRequest(`${key} must be an ISO timestamp`);
  return v;
}

/** A required, non-empty query value. */
export function requireQuery(url: URL, key: string): string {
  const v = url.searchParams.get(key);
  if (v === null || v.trim() === "") throw badRequest(`${key} is required`);
  return v;
}
