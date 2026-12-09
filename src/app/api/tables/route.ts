// GET  /api/tables          -> DiningTable[]. Staff with `orders`: it hands out every table's QR token.
// GET  /api/tables?token=X  -> DiningTable | null (lookup by QR token). Public: the diner app uses it.
// POST /api/tables { name } -> DiningTable (Available, new token); 409 DUPLICATE. Staff with `tables`.
import { handleApi, handleStaffApi, readBody, readTableInput } from "@/data/api-route";

export async function GET(request: Request): Promise<Response> {
  const token = new URL(request.url).searchParams.get("token");
  if (token !== null) return handleApi(async (store) => store.getTableByToken(token));
  return handleStaffApi(request, "orders", async (store) => store.listTables());
}

export async function POST(request: Request): Promise<Response> {
  return handleStaffApi(request, "tables", async (store) => store.createTable(readTableInput(await readBody(request))));
}
