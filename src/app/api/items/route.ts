// POST /api/items ItemInput -> Item. Staff with `menu`.
import { handleStaffApi, readBody, readItemInput } from "@/data/api-route";

export async function POST(request: Request): Promise<Response> {
  return handleStaffApi(request, "menu", async (store) => store.createItem(readItemInput(await readBody(request))));
}
