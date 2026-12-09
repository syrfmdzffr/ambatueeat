// PUT    /api/promotions/:id PromotionInput -> Promotion
// DELETE /api/promotions/:id -> { ok: true }; 409 IN_USE once any order used it.
// Staff with `promotions`.
import { handleStaffApi, readBody, readPromotionInput } from "@/data/api-route";

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "promotions", async (store) =>
    store.updatePromotion((await ctx.params).id, readPromotionInput(await readBody(request))),
  );
}

export async function DELETE(request: Request, ctx: Ctx): Promise<Response> {
  return handleStaffApi(request, "promotions", async (store) => {
    await store.deletePromotion((await ctx.params).id);
  });
}
