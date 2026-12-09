// GET /api/order-history?status=…&since=ISO&until=ISO&offset=0&limit=20 -> OrderPage
// (newest first, with the total across pages). `until` is exclusive. Staff with `history`.
import { handleStaffApi, parseOrderFilter, parsePage } from "@/data/api-route";

export async function GET(request: Request): Promise<Response> {
  return handleStaffApi(request, "history", async (store) => {
    const url = new URL(request.url);
    return store.pageOrders(parseOrderFilter(url.searchParams), parsePage(url));
  });
}
