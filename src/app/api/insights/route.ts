// GET /api/insights?range=today|7d|30d -> Insights (staff with `dashboard`)
// GET /api/insights?from=YYYY-MM-DD&to=YYYY-MM-DD -> Insights over Malaysia days, `to` included
// (staff with `reports`). A range that does not parse answers 400 before the session is read.
import { connection } from "next/server";
import { errorResponse, handleStaffApi, insightsPermission, parseInsightsRange } from "@/data/api-route";
import { isStoreError } from "@/data/store";
import type { InsightsRange } from "@/domain/insights";
import { isDemoMode } from "@/lib/env";

export async function GET(request: Request): Promise<Response> {
  await connection();
  // Demo mode has no API at all, whatever the query.
  if (isDemoMode()) return errorResponse("NOT_FOUND");
  let range: InsightsRange;
  try {
    range = parseInsightsRange(new URL(request.url).searchParams);
  } catch (e) {
    if (isStoreError(e)) return errorResponse(e.code);
    throw e;
  }
  return handleStaffApi(request, insightsPermission(range), (store) => store.getInsights(range));
}
