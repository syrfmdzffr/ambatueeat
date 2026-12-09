// PUT    /api/categories/:id { nameEn, nameBm, sortOrder } -> Category
// DELETE /api/categories/:id -> { ok: true }; 409 IN_USE while any item (archived too) uses it.
// Staff with `menu`.
import { handleStaffApi, readBody, readCategoryInput } from "@/data/api-route";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "menu", async (store) =>
    store.updateCategory((await ctx.params).id, readCategoryInput(await readBody(request))),
  );
}

export async function DELETE(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "menu", async (store) => {
    await store.deleteCategory((await ctx.params).id);
  });
}
