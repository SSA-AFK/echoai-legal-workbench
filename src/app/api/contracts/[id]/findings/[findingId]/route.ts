import { protect } from "@/lib/auth/guard";
import { z } from "zod";
import { applyChanges, contractById, ensureEditable, findingsFor } from "@/lib/domain/contracts";
import { getDb, transaction } from "@/lib/db/client";
import { HttpError, nonempty, readJson, respond, type RouteContext } from "@/lib/http";
import { audit, encode, now, preferences } from "@/lib/db/store";

const schema = z.object({
  ignoreReason: z.string().trim().max(500).optional(),
  status: z.enum(["accepted", "ignored"]), applySuggestion: z.boolean().default(false), baseVersionId: nonempty.optional(),
}).refine(input => !input.applySuggestion || input.status === "accepted" && !!input.baseVersionId,
  "应用建议时需要 accepted 和 baseVersionId");

function handlePATCH(request: Request, context: RouteContext<{ id: string; findingId: string }>): Promise<Response> {
  return respond(async () => {
    const { id, findingId } = await context.params;
    const input = await readJson(request, schema);
    return transaction(getDb(), () => {
      const contract = contractById(id);
      ensureEditable(contract);
      const finding = findingsFor(contract.currentVersionId).find(item => item.id === findingId);
      if (!finding) throw new HttpError(404, "当前版本没有此风险项");
      if (input.applySuggestion && (!finding.suggestion.trim() || !finding.excerptGrounded)) {
        throw new HttpError(422, "当前风险项没有可应用的已溯源建议");
      }
      if (input.baseVersionId && input.baseVersionId !== contract.currentVersionId) throw new HttpError(409, "合同版本已更新");
      const ignoreReason = input.status === "ignored" ? input.ignoreReason : undefined;
      if (input.status === "ignored" && finding.riskLevel === "high" && !ignoreReason)
        throw new HttpError(422, "忽略高风险须填写理由");
      const updated = { ...finding, ignoreReason, status: input.status, decidedBy: preferences().name, decidedAt: now() };
      const revision = input.applySuggestion ? applyChanges(id, input.baseVersionId!,
        [{ clauseUid: finding.clauseUid, body: finding.suggestion }], "manual_edit", "采纳审查建议", updated) : undefined;
      const applied = !!revision && revision.version.id !== finding.versionId;
      if (!applied) {
        getDb().prepare("UPDATE review_findings SET status = ?, data = ? WHERE id = ?")
          .run(updated.status, encode(updated), findingId);
      }
      const currentFindings = applied ? findingsFor(revision.version.id) : findingsFor(finding.versionId);
      audit(id, input.status === "accepted" ? "finding_accepted" : "finding_ignored", {
        findingId, ignoreReason, clauseUid: finding.clauseUid, versionId: revision?.version.id ?? finding.versionId,
      });
      return Response.json({ ...revision, finding: updated, findings: currentFindings });
    });
  });
}

export const PATCH = protect("contract-edit", handlePATCH);
