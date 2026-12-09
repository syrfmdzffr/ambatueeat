// POST /api/tables/:id/token -> DiningTable with a new QR token (the old one stops working).
// 409 TABLE_OCCUPIED unless Available with no open session. Staff with `tables`.
import { handleStaffApi } from "@/data/api-route";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleStaffApi(request, "tables", async (store) => store.regenerateTableToken((await ctx.params).id));
}
