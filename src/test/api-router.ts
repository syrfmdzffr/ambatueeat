// Test helper: dispatches a Request to the /api route handlers like the Next.js router would.
// Node environment only. The test file must vi.mock the server store before calling it.
import * as menuRoute from "@/app/api/menu/route";
import * as categoriesRoute from "@/app/api/categories/route";
import * as categoryRoute from "@/app/api/categories/[id]/route";
import * as itemsRoute from "@/app/api/items/route";
import * as itemRoute from "@/app/api/items/[id]/route";
import * as itemAvailabilityRoute from "@/app/api/items/[id]/availability/route";
import * as tablesRoute from "@/app/api/tables/route";
import * as tableRoute from "@/app/api/tables/[id]/route";
import * as tableTokenRoute from "@/app/api/tables/[id]/token/route";
import * as promosRoute from "@/app/api/promos/route";
import * as promotionsRoute from "@/app/api/promotions/route";
import * as promotionRoute from "@/app/api/promotions/[id]/route";
import * as staffRoute from "@/app/api/staff/route";
import * as staffMemberRoute from "@/app/api/staff/[id]/route";
import * as staffPasswordRoute from "@/app/api/staff/[id]/password/route";
import * as sessionsRoute from "@/app/api/sessions/route";
import * as sessionRoute from "@/app/api/sessions/[id]/route";
import * as participantsRoute from "@/app/api/sessions/[id]/participants/route";
import * as cartRoute from "@/app/api/sessions/[id]/cart/route";
import * as ordersRoute from "@/app/api/orders/route";
import * as orderHistoryRoute from "@/app/api/order-history/route";
import * as orderRoute from "@/app/api/orders/[id]/route";
import * as payRoute from "@/app/api/orders/[id]/pay/route";
import * as statusRoute from "@/app/api/orders/[id]/status/route";
import * as sharesRoute from "@/app/api/orders/[id]/shares/route";
import * as billSharePayRoute from "@/app/api/bill-shares/[id]/pay/route";
import * as loginRoute from "@/app/api/auth/login/route";
import * as logoutRoute from "@/app/api/auth/logout/route";
import * as meRoute from "@/app/api/auth/me/route";
import * as insightsRoute from "@/app/api/insights/route";
import * as kitchenStatsRoute from "@/app/api/kitchen-stats/route";
import * as pairsRoute from "@/app/api/pairs/route";
import * as assistantRoute from "@/app/api/assistant/route";

type Method = "GET" | "POST" | "PUT" | "DELETE";
type Handler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;
type RouteModule = Partial<Record<Method, Handler>>;

// Pattern -> module, mirroring the file system under src/app/api.
const routes: [RegExp, RouteModule][] = [
  [/^\/api\/menu$/, menuRoute],
  [/^\/api\/categories$/, categoriesRoute],
  [/^\/api\/categories\/([^/]+)$/, categoryRoute],
  [/^\/api\/items$/, itemsRoute],
  [/^\/api\/items\/([^/]+)$/, itemRoute],
  [/^\/api\/items\/([^/]+)\/availability$/, itemAvailabilityRoute],
  [/^\/api\/tables$/, tablesRoute],
  [/^\/api\/tables\/([^/]+)$/, tableRoute],
  [/^\/api\/tables\/([^/]+)\/token$/, tableTokenRoute],
  [/^\/api\/promos$/, promosRoute],
  [/^\/api\/promotions$/, promotionsRoute],
  [/^\/api\/promotions\/([^/]+)$/, promotionRoute],
  [/^\/api\/staff$/, staffRoute],
  [/^\/api\/staff\/([^/]+)$/, staffMemberRoute],
  [/^\/api\/staff\/([^/]+)\/password$/, staffPasswordRoute],
  [/^\/api\/sessions$/, sessionsRoute],
  [/^\/api\/sessions\/([^/]+)$/, sessionRoute],
  [/^\/api\/sessions\/([^/]+)\/participants$/, participantsRoute],
  [/^\/api\/sessions\/([^/]+)\/cart$/, cartRoute],
  [/^\/api\/orders$/, ordersRoute],
  [/^\/api\/order-history$/, orderHistoryRoute],
  [/^\/api\/orders\/([^/]+)$/, orderRoute],
  [/^\/api\/orders\/([^/]+)\/pay$/, payRoute],
  [/^\/api\/orders\/([^/]+)\/status$/, statusRoute],
  [/^\/api\/orders\/([^/]+)\/shares$/, sharesRoute],
  [/^\/api\/bill-shares\/([^/]+)\/pay$/, billSharePayRoute],
  [/^\/api\/auth\/login$/, loginRoute],
  [/^\/api\/auth\/logout$/, logoutRoute],
  [/^\/api\/auth\/me$/, meRoute],
  [/^\/api\/insights$/, insightsRoute],
  [/^\/api\/kitchen-stats$/, kitchenStatsRoute],
  [/^\/api\/pairs$/, pairsRoute],
  [/^\/api\/assistant$/, assistantRoute],
];

/** Calls the route handler for `req` (404 for an unknown path, 405 for a method it lacks). */
export async function dispatchApi(req: Request): Promise<Response> {
  const { pathname } = new URL(req.url);
  for (const [pattern, mod] of routes) {
    const m = pattern.exec(pathname);
    if (!m) continue;
    const handler = mod[req.method as Method];
    if (!handler) return new Response(null, { status: 405 });
    // Every dynamic segment under /api is named [id]; routes without one ignore params.
    return handler(req, { params: Promise.resolve({ id: decodeURIComponent(m[1] ?? "") }) });
  }
  return new Response(null, { status: 404 });
}
