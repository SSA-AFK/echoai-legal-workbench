import { protect } from "@/lib/auth/guard";
import { z } from "zod";
import { applyChanges, changesInput } from "@/lib/domain/contracts";
import { getDb, transaction } from "@/lib/db/client";
import { nonempty, readJson, respond, type RouteContext } from "@/lib/http";
import { prepareRevision } from "@/lib/domain/revision";

const common = { baseVersionId: nonempty, summary: nonempty.optional() };
const inputSchema = z.union([
  z.object({ ...common, mode: z.literal("manual").optional(), changes: changesInput }).strict(),
  z.object({ ...common, mode: z.literal("ai").optional(), instruction: nonempty.max(10000), clauseUids: z.array(nonempty).min(1).optional() }).strict(),
]);

function handlePOST(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    const { id } = await context.params;
    const input = await readJson(request, inputSchema);
    if ("changes" in input) {
      return Response.json(transaction(getDb(), () => applyChanges(id, input.baseVersionId, input.changes, "manual_edit",
        input.summary ?? (input.changes.some(change => "field" in change) ? "手动修改合同内容" : "手动修改条款"))));
    }
    const revision = await prepareRevision(id, input.baseVersionId, input.instruction, input.clauseUids);
    const result = transaction(getDb(), () => applyChanges(id, input.baseVersionId, revision.changes, "ai_revision",
      input.summary ?? input.instruction));
    return Response.json({ ...result, ...revision });
  });
}

export const POST = protect("contract-edit", handlePOST);
