import { protect } from "@/lib/auth/guard";
import { getDb, transaction } from "@/lib/db/client";
import { readJson, requireKnowledgeMaintainer, respond, type RouteContext } from "@/lib/http";
import { libraryName, ruleById, ruleInput } from "@/lib/domain/knowledge";
import { audit, encode, now } from "@/lib/db/store";

function handlePATCH(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    requireKnowledgeMaintainer(request);
    const { id } = await context.params;
    const input = await readJson(request, ruleInput.partial());
    return transaction(getDb(), () => {
      const original = ruleById(id);
      const rule = { ...original, ...input, signals: input.signals === null ? undefined : input.signals ?? original.signals,
        kbName: libraryName(input.kbId ?? original.kbId), updatedAt: now() };
      getDb().prepare("UPDATE playbook_rules SET data = ? WHERE id = ?").run(encode(rule), id);
      audit(null, "admin_rule_updated", { ruleId: id });
      return Response.json({ rule });
    });
  });
}

function handleDELETE(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    requireKnowledgeMaintainer(request);
    const { id } = await context.params;
    return transaction(getDb(), () => {
      ruleById(id);
      getDb().prepare("DELETE FROM playbook_rules WHERE id = ?").run(id);
      audit(null, "admin_rule_deleted", { ruleId: id });
      return new Response(null, { status: 204 });
    });
  });
}

export const PATCH = protect("account", handlePATCH);

export const DELETE = protect("account", handleDELETE);
