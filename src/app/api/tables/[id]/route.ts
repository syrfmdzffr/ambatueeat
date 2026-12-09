// PUT    /api/tables/:id { name } -> DiningTable (rename only)
// DELETE /api/tables/:id -> { archived }: archived when it has any order or session, else removed;
//        409 TABLE_OCCUPIED unless Available with no open session.
// Staff with `tables`.
import { handleStaffApi, readBody, readTableInput } from "@/data/api-route";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "tables", async (store) =>
    store.updateTable((await ctx.params).id, readTableInput(await readBody(request))),
  );
}

export async function DELETE(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "tables", async (store) => store.deleteTable((await ctx.params).id));
}
