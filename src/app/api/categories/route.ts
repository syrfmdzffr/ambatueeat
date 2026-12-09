// POST /api/categories { nameEn, nameBm, sortOrder } -> Category. Staff with `menu`.
import { handleStaffApi, readBody, readCategoryInput } from "@/data/api-route";

export async function POST(request: Request): Promise<Response> {
  return handleStaffApi(request, "menu", async (store) => store.createCategory(readCategoryInput(await readBody(request))));
}
