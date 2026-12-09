// Server-only helpers shared by the /api route handlers.
// Every handler goes through handleApi (diner routes) or handleStaffApi (everything staff use):
// always dynamic (connection()), refused in demo mode, and StoreError mapped to JSON
// `{ error: code }` with the status from errorResponse.
import { connection } from "next/server";
import { readStaff, type StaffMember } from "@/auth/staff-session";
import type {
  CategoryInput,
  EmployeeInput,
  ItemInput,
  PromotionInput,
  TableInput,
} from "@/domain/admin-input";
import type { InsightsRange } from "@/domain/insights";
import { MAX_QTY, isValidQty, isValidRemarks, normalizeDisplayName } from "@/domain/limits";
import { mytRange } from "@/domain/myt";
import { can, type Permission } from "@/domain/permissions";
import type { OrderStatus, Role, SplitMethod } from "@/domain/types";
import { isDemoMode, sessionSecret } from "@/lib/env";
import { TABLE_PARAM } from "@/lib/table-scope";
import { getServerStore, type ServerStore } from "./server-store";
import { StoreError, checkPage, type OrderFilter, type StoreErrorCode } from "./store";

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

/**
 * Like handleApi (demo mode answers 404), for public GET routes whose answer may be shared by
 * every visitor: a success carries `Cache-Control: public, s-maxage=…, stale-while-revalidate=3600`
 * so a CDN can serve it; errors stay no-store. Still dynamic (connection()), so the build never
 * prerenders a database read. Only for answers that hold nothing private.
 */
export async function handlePublicApi(
  run: (store: ServerStore) => Promise<unknown>,
  opts: { sMaxAgeSec: number },
): Promise<Response> {
  const res = await handleApi(run);
  if (!res.ok) return res;
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", `public, s-maxage=${opts.sMaxAgeSec}, stale-while-revalidate=3600`);
  return new Response(res.body, { status: res.status, headers });
}

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF second line (after SameSite=Lax): a write with a body must say application/json, which a
 * plain cross-site HTML form cannot send without a CORS preflight. A write with no body passes.
 * Next.js hands route handlers a body stream even for a request sent without one, so a write with
 * no Content-Type is read (from a clone) to tell an empty body from a bare one.
 */
export async function isJsonWriteOrNoBody(request: Request): Promise<boolean> {
  if (!WRITE_METHODS.has(request.method.toUpperCase())) return true;
  const type = request.headers.get("content-type");
  if (type !== null) return type.split(";")[0].trim().toLowerCase() === "application/json";
  if (request.body === null) return true;
  try {
    return (await request.clone().arrayBuffer()).byteLength === 0;
  } catch {
    return false;
  }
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
  if (!(await isJsonWriteOrNoBody(request))) return errorResponse("BAD_REQUEST");
  return respond(async () => {
    const store = await getServerStore();
    const staff = await readStaff(request, store, sessionSecret(), new Date());
    if (!staff) throw new StoreError("UNAUTHENTICATED");
    if (!can(staff.role, permission)) throw new StoreError("FORBIDDEN", `${staff.role} lacks ${permission}`);
    return run(store, staff);
  });
}

/**
 * Like handleApi (demo mode answers 404), for routes about one order that a diner at the order's
 * table may call. A write whose body is not application/json answers 400 BAD_REQUEST. A signed-in
 * staff member holding `orders` runs `run`, as does a request whose `?table=` names the QR token
 * of the order's own (non-archived) table. No staff cookie and no token answers 401
 * UNAUTHENTICATED; any other refusal (another table's token, an unknown token or order) answers
 * 404 NOT_FOUND, so the answer never tells whether an order exists. `run` is never called on refusal.
 */
export async function handleOrderScopedApi(
  request: Request,
  orderId: () => Promise<string>,
  run: (store: ServerStore) => Promise<unknown>,
): Promise<Response> {
  await connection();
  if (isDemoMode()) return errorResponse("NOT_FOUND");
  if (!(await isJsonWriteOrNoBody(request))) return errorResponse("BAD_REQUEST");
  return respond(async () => {
    const store = await getServerStore();
    const staff = await readStaff(request, store, sessionSecret(), new Date());
    if (staff && can(staff.role, "orders")) return run(store);
    const token = new URL(request.url).searchParams.get(TABLE_PARAM);
    if (token === null || token === "") {
      if (!staff) throw new StoreError("UNAUTHENTICATED");
      throw new StoreError("NOT_FOUND");
    }
    const [table, order] = await Promise.all([store.getTableByToken(token), store.getOrder(await orderId())]);
    if (!table || !order || order.tableId !== table.id) throw new StoreError("NOT_FOUND");
    return run(store);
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

/** Order filters from a query: `status` (repeatable), `since`, `until` and `session`. */
export function parseOrderFilter(params: URLSearchParams): OrderFilter {
  const filter: OrderFilter = {};
  const statuses = params.getAll("status");
  if (statuses.length > 0) filter.statuses = statuses.map(parseOrderStatus);
  const since = parseSince(params.get("since"));
  if (since !== undefined) filter.since = since;
  const until = parseSince(params.get("until"), "until");
  if (until !== undefined) filter.until = until;
  // Present but empty matches nothing, as in the stores.
  const session = params.get("session");
  if (session !== null) filter.sessionId = session;
  return filter;
}

function queryInt(url: URL, key: string, fallback: number): number {
  const v = url.searchParams.get(key);
  if (v === null || v === "") return fallback;
  if (!/^-?\d+$/.test(v)) throw badRequest(`${key} must be a whole number`);
  return Number(v);
}

/** `offset` (default 0) and `limit` (default 20) from the query; BAD_REQUEST outside the store's bounds. */
export function parsePage(url: URL): { offset: number; limit: number } {
  const page = { offset: queryInt(url, "offset", 0), limit: queryInt(url, "limit", 20) };
  checkPage(page);
  return page;
}

// ---------------------------------------------------------------------------
// Admin inputs. These readers check JSON types only; the stores apply the domain rules
// (src/domain/admin-input.ts), so demo and real mode refuse the same values.

function requireNumber(body: Record<string, unknown>, key: string): number {
  const v = body[key];
  if (typeof v !== "number" || !Number.isFinite(v)) throw badRequest(`${key} must be a number`);
  return v;
}

function nullableNumber(body: Record<string, unknown>, key: string): number | null {
  return body[key] === null || body[key] === undefined ? null : requireNumber(body, key);
}

function requireStringArray(body: Record<string, unknown>, key: string): string[] {
  const v = body[key];
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) throw badRequest(`${key} must be a list of strings`);
  return v;
}

export function readCategoryInput(body: Record<string, unknown>): CategoryInput {
  return {
    nameEn: requireString(body, "nameEn"),
    nameBm: requireString(body, "nameBm"),
    sortOrder: requireNumber(body, "sortOrder"),
  };
}

export function readItemInput(body: Record<string, unknown>): ItemInput {
  return {
    categoryId: requireString(body, "categoryId"),
    nameEn: requireString(body, "nameEn"),
    nameBm: requireString(body, "nameBm"),
    descEn: optionalString(body, "descEn") ?? "",
    descBm: optionalString(body, "descBm") ?? "",
    priceSen: requireNumber(body, "priceSen"),
    imageUrl: optionalString(body, "imageUrl") ?? null,
    halal: requireBoolean(body, "halal"),
    spiceLevel: requireNumber(body, "spiceLevel") as ItemInput["spiceLevel"],
    allergens: requireStringArray(body, "allergens"),
    prepTargetMin: requireNumber(body, "prepTargetMin"),
    available: requireBoolean(body, "available"),
  };
}

export function readTableInput(body: Record<string, unknown>): TableInput {
  return { name: requireString(body, "name") };
}

export function readPromotionInput(body: Record<string, unknown>): PromotionInput {
  return {
    code: requireString(body, "code"),
    percent: requireNumber(body, "percent"),
    validFrom: requireString(body, "validFrom"),
    validTo: requireString(body, "validTo"),
    active: requireBoolean(body, "active"),
  };
}

export function readEmployeeInput(body: Record<string, unknown>): EmployeeInput {
  return {
    name: requireString(body, "name"),
    role: requireString(body, "role") as Role,
    type: requireString(body, "type") as EmployeeInput["type"],
    hourlyRateSen: nullableNumber(body, "hourlyRateSen"),
  };
}

// ---------------------------------------------------------------------------
// Insights

const RANGE_PRESETS = ["today", "7d", "30d"] as const;
/**
 * `range=today|7d|30d`, or `from=YYYY-MM-DD&to=YYYY-MM-DD` (both required). Anything else, or
 * both forms together, is BAD_REQUEST, as is a custom range mytRange refuses (a bad date, from
 * after to, more than 366 days). Needs no clock, so a route can refuse before any session check.
 */
export function parseInsightsRange(params: URLSearchParams): InsightsRange {
  const range = params.get("range");
  const from = params.get("from");
  const to = params.get("to");
  if (range !== null) {
    if (from !== null || to !== null) throw badRequest("give range, or from and to, not both");
    const preset = RANGE_PRESETS.find((p) => p === range);
    if (!preset) throw badRequest(`unknown range ${range}`);
    return { preset };
  }
  if (from === null || to === null) throw badRequest("range, or from and to, is required");
  if (mytRange(from, to) === null) throw badRequest("from and to must be YYYY-MM-DD, in order, at most 366 days");
  return { from, to };
}

/** Presets are the dashboard's (`dashboard`); a custom range is a report (`reports`). */
export function insightsPermission(range: InsightsRange): Permission {
  return "preset" in range ? "dashboard" : "reports";
}
