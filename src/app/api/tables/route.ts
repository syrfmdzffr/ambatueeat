// GET /api/tables          -> DiningTable[]. Staff with `orders`: it hands out every table's QR token.
// GET /api/tables?token=X  -> DiningTable | null (lookup by QR token). Public: the diner app uses it.
import { handleApi, handleStaffApi } from "@/data/api-route";

export async function GET(request: Request): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token");
  if (token !== null) return handleApi(async (store) => store.getTableByToken(token));
  return handleStaffApi(request, "orders", async (store) => store.listTables());
}
