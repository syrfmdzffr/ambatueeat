// GET /api/tables          -> DiningTable[]
// GET /api/tables?token=X  -> DiningTable | null (lookup by QR token)
import { handleApi } from "@/data/api-route";

export async function GET(request: Request): Promise<Response> {
  return handleApi(async (store) => {
    const token = new URL(request.url).searchParams.get("token");
    return token === null ? store.listTables() : store.getTableByToken(token);
  });
}
