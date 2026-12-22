import { z } from "zod";
import { category, nonempty, readJson, requireAdmin, respond, stance } from "@/lib/http";
import { hitTestKnowledge } from "@/lib/ai/retrieval";

export const runtime = "nodejs";

const hitTestInput = z.object({
  query: nonempty.max(1800),
  category: z.union([category, z.literal("all")]).optional(),
  stance: z.union([stance, z.literal("all")]).optional(),
  limit: z.number().int().min(1).max(20).optional(),
  rerank: z.boolean().optional(),
});

export function POST(request: Request): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
    const input = await readJson(request, hitTestInput);
    return Response.json(
      hitTestKnowledge(input.query, {
        category: input.category,
        stance: input.stance,
        limit: input.limit,
        rerank: input.rerank,
      })
    );
  });
}
