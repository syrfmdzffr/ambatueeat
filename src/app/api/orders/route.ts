// GET  /api/orders?status=New&status=Cooking&since=ISO&until=ISO&session=ID -> Order[] (newest first)
//      With `session`: public (a diner's own orders). Otherwise staff: only active statuses and no
//      since/until (the kitchen board, live orders) need `orders`; anything else needs `history`.
// POST /api/orders { sessionId, promoCode? }            -> Order (PendingPayment)
import {
  handleApi,
  handleStaffApi,
  optionalString,
  parseOrderStatus,
  parseSince,
  readBody,
  requireString,
} from "@/data/api-route";
import type { OrderFilter } from "@/data/store";
import { ACTIVE_ORDER_STATUSES } from "@/domain/order-status";
import type { Permission } from "@/domain/permissions";

/** `orders` for a list of active orders only, with no date range; `history` for anything else. */
function permissionFor(params: URLSearchParams): Permission {
  const statuses = params.getAll("status");
  const activeOnly =
    statuses.length > 0 && statuses.every((s) => (ACTIVE_ORDER_STATUSES as readonly string[]).includes(s));
  const ranged = Boolean(params.get("since")) || Boolean(params.get("until"));
  return activeOnly && !ranged ? "orders" : "history";
}

function filterOf(params: URLSearchParams): OrderFilter {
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

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  if (params.has("session")) return handleApi(async (store) => store.listOrders(filterOf(params)));
  return handleStaffApi(request, permissionFor(params), async (store) => store.listOrders(filterOf(params)));
}

export async function POST(request: Request): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    return store.createOrder(requireString(body, "sessionId"), optionalString(body, "promoCode"));
  });
}
