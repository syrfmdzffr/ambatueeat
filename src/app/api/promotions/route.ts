// GET  /api/promotions -> Promotion[] (by code)
// POST /api/promotions PromotionInput -> Promotion; 409 DUPLICATE for a code in use.
// Staff with `promotions`. (Diners look a code up with GET /api/promos?code=.)
import { handleStaffApi, readBody, readPromotionInput } from "@/data/api-route";

export async function GET(request: Request): Promise<Response> {
  return handleStaffApi(request, "promotions", async (store) => store.listPromotions());
}

export async function POST(request: Request): Promise<Response> {
  return handleStaffApi(request, "promotions", async (store) =>
    store.createPromotion(readPromotionInput(await readBody(request))),
  );
}
