// POST /api/sessions { tableId } -> TableSession (the table's open session, or a new one)
import { handleApi, readBody, requireString } from "@/data/api-route";

export async function POST(request: Request): Promise<Response> {
  return handleApi(async (store) => {
    const body = await readBody(request);
    return store.openSession(requireString(body, "tableId"));
  });
}
