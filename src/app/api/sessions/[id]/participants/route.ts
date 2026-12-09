// POST /api/sessions/:id/participants { displayName } -> Participant
import { handleApi, readBody, requireString } from "@/data/api-route";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    return store.joinSession((await ctx.params).id, requireString(body, "displayName"));
  });
}
