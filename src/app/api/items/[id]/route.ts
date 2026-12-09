// PUT    /api/items/:id ItemInput -> Item
// DELETE /api/items/:id -> { archived }: archived when any order used it, else removed.
// Staff with `menu`.
import { handleStaffApi, readBody, readItemInput } from "@/data/api-route";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "menu", async (store) =>
    store.updateItem((await ctx.params).id, readItemInput(await readBody(request))),
  );
}

export async function DELETE(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "menu", async (store) => store.deleteItem((await ctx.params).id));
}
