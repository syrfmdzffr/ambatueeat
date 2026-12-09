// GET /api/kitchen-stats -> KitchenStats: average paid→ready today (Malaysia day) and how many
// orders became ready today. Every staff role (`kitchen`).
import { handleStaffApi } from "@/data/api-route";

export async function GET(request: Request): Promise<Response> {
  return handleStaffApi(request, "kitchen", (store) => store.getKitchenStats());
}
