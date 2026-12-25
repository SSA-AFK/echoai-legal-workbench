import { protect } from "@/lib/auth/guard";
import { z } from "zod";
import { LLMClient } from "@/lib/ai/llm";
import { analyzeContract } from "@/lib/domain/analysis";
import { contractAtVersion, contractById, versionById } from "@/lib/domain/contracts";
import { nonempty, readJson, respond, type RouteContext } from "@/lib/http";

const input = z.object({ versionId: nonempty, semantic: z.boolean().default(false) });

function handlePOST(request: Request, context: RouteContext) {
  return respond(async () => {
    const { id } = await context.params;
    const { versionId, semantic } = await readJson(request, input);
    let contract = contractById(id);
    const version = versionById(id, versionId);
    contract = contractAtVersion(contract, version);
    const result = analyzeContract(contract, version);
    const client = new LLMClient();
    const enhanced = semantic && client.engineMode === "live_llm";
    if (enhanced) {
      const fields = result.fields.filter(f => f.value === "未识别");
      const missing = result.checklist.filter(c => !c.source);
      const extra = await client.analyze(version.clauses, fields.map(f => f.label), missing.map(c => c.label), contract.stance);
      for (const field of fields) {
        const match = extra.fields.find(f => f.label === field.label);
        if (match) {
          field.value = match.source.originalExcerpt;
          field.sources = [match.source];
        }
      }
      for (const item of missing) item.source = extra.topics.find(t => t.label === item.label)?.source;
      result.conflicts.push(...extra.conflicts.map(c => ({ ...c, label: "AI 提示 · " + c.label })));
    }
    return Response.json({ ...result, enhanced, available: client.engineMode === "live_llm" });
  });
}

export const POST = protect("contract", handlePOST);
