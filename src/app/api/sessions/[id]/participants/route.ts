// POST /api/sessions/:id/participants { displayName (trimmed, 1-40 chars) } -> Participant
import { handleApi, readBody, requireDisplayName } from "@/data/api-route";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    return store.joinSession((await ctx.params).id, requireDisplayName(body, "displayName"));
  });
}
