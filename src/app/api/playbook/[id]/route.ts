import { getDb, transaction } from "@/lib/db/client";
import { readJson, requireAdmin, respond, type RouteContext } from "@/lib/http";
import { libraryName, ruleById, ruleInput } from "@/lib/domain/knowledge";
import { audit, encode, now } from "@/lib/db/store";

export function PATCH(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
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

export function DELETE(request: Request, context: RouteContext): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
    const { id } = await context.params;
    return transaction(getDb(), () => {
      ruleById(id);
      getDb().prepare("DELETE FROM playbook_rules WHERE id = ?").run(id);
      audit(null, "admin_rule_deleted", { ruleId: id });
      return new Response(null, { status: 204 });
    });
  });
}
