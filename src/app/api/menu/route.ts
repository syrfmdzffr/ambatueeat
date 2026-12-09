// GET /api/menu -> { categories, items }
import { handleApi } from "@/data/api-route";

export async function GET(): Promise<Response> {
  return handleApi(async (store) => {
    const [categories, items] = await Promise.all([store.listCategories(), store.listItems()]);
    return { categories, items };
  });
}
