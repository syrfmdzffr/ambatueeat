// Browser side of the AI fallback: one POST to /api/assistant. The answer is ids or a reason only.
import { apiRequest } from "@/data/http-store";
import type { AssistantAnswer } from "./ai-answer";

export async function askMenu(query: string): Promise<AssistantAnswer> {
  return apiRequest<AssistantAnswer>("POST", "/api/assistant", { query });
}
