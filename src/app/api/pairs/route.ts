// GET /api/pairs -> { pairs: PublicPair[] }: "often ordered together" rules over the last 30 days.
// Public and CDN-cacheable for 10 minutes. Item ids and a confidence only: no order ids, tables,
// times, counts or sessions; a pair needs 5 orders together and archived dishes are left out.
import { handlePublicApi } from "@/data/api-route";

export async function GET(): Promise<Response> {
  return handlePublicApi(async (store) => ({ pairs: await store.getPairings() }), { sMaxAgeSec: 600 });
}
