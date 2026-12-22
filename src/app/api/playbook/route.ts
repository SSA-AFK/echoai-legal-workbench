import { protect } from "@/lib/auth/guard";
import { getDb, transaction } from "@/lib/db/client";
import { readJson, requireAdmin, respond } from "@/lib/http";
import { libraryName, ruleInput } from "@/lib/domain/knowledge";
import { audit, encode, id, now, rows } from "@/lib/db/store";

function handleGET(_request: Request): Response {
  return Response.json({ playbookRules: rows("SELECT data FROM playbook_rules ORDER BY rowid") });
}

function handlePOST(request: Request): Promise<Response> {
  return respond(async () => {
    requireAdmin(request);
    const input = await readJson(request, ruleInput);
    return transaction(getDb(), () => {
      const rule = { ...input, signals: input.signals ?? undefined, id: id(), kbName: libraryName(input.kbId), updatedAt: now() };
      getDb().prepare("INSERT INTO playbook_rules VALUES (?, ?)").run(rule.id, encode(rule));
      audit(null, "admin_rule_created", { ruleId: rule.id });
      return Response.json({ rule }, { status: 201 });
    });
  });
}

export const GET = protect("account", handleGET);

export const POST = protect("account", handlePOST);
