// GET /api/promos?code=X -> Promotion | null (case-insensitive; usability is checked at order time)
import { handleApi, requireQuery } from "@/data/api-route";

export async function GET(request: Request): Promise<Response> {
  return handleApi((store) => store.findPromo(requireQuery(new URL(request.url), "code")));
}
