// GET  /api/orders?status=New&status=Cooking&since=ISO&session=ID -> Order[] (newest first)
// POST /api/orders { sessionId, promoCode? }            -> Order (PendingPayment)
import { handleApi, optionalString, parseOrderStatus, parseSince, readBody, requireString } from "@/data/api-route";
import type { OrderFilter } from "@/data/store";

// TODO(plan 4): staff auth
export async function GET(request: Request): Promise<Response> {
  return handleApi(async (store) => {
    const params = new URL(request.url).searchParams;
    const filter: OrderFilter = {};
    const statuses = params.getAll("status");
    if (statuses.length > 0) filter.statuses = statuses.map(parseOrderStatus);
    const since = parseSince(params.get("since"));
    if (since !== undefined) filter.since = since;
    // Present but empty matches nothing, as in the stores.
    const session = params.get("session");
    if (session !== null) filter.sessionId = session;
    return store.listOrders(filter);
  });
}

export async function POST(request: Request): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    return store.createOrder(requireString(body, "sessionId"), optionalString(body, "promoCode"));
  });
}
