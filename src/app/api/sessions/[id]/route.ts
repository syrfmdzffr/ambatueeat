// GET /api/sessions/:id -> SessionView
import { handleApi } from "@/data/api-route";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => store.getSession((await ctx.params).id));
}
