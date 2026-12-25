import { renderWordReview } from "@/lib/documents/review-docx";
import { reviewEdits } from "@/lib/documents/diff";
import { exportDocument } from "@/lib/documents/exporter";
import { contractAtVersion, versionById } from "@/lib/domain/contracts";
import { ensureDocumentStorage } from "@/lib/db/client";
import { protect } from "@/lib/auth/guard";
import { z } from "zod";
import { applyChanges, contractById, ensureEditable, findingsFor } from "@/lib/domain/contracts";
import { getDb, transaction } from "@/lib/db/client";
import { HttpError, nonempty, readJson, respond, type RouteContext } from "@/lib/http";
import { audit, encode, now, preferences } from "@/lib/db/store";

const schema = z.object({
  choices: z.string().regex(/^[ar]+$/).optional(),
  expectedSuggestion: z.string().optional(),
  ignoreReason: z.string().trim().max(500).optional(),
  status: z.enum(["accepted", "ignored"]), applySuggestion: z.boolean().default(false), baseVersionId: nonempty.optional(),
}).refine(input => !input.applySuggestion || input.status === "accepted" && !!input.baseVersionId,
  "应用建议时需要 accepted 和 baseVersionId");

function target(id: string, findingId: string, base: string) {
  const contract = contractById(id);
  if (contract.currentVersionId !== base) throw new HttpError(409, "合同版本已更新");
  const version = versionById(id, base);
  const finding = findingsFor(base).find(f => f.id === findingId);
  if (!finding) throw new HttpError(404, "当前版本没有此风险项");
  const clause = version.clauses.find(c => c.clauseUid === finding.clauseUid);
  if (!clause || !finding.excerptGrounded || !finding.suggestion.trim())
    throw new HttpError(422, "当前风险项没有可应用的已溯源建议");
  ensureDocumentStorage(getDb());
  const saved = getDb().prepare("SELECT docx FROM contract_documents WHERE version_id=?").get(base);
  return { contract, version, finding, anchor: { clauses: version.clauses, clauseUid: clause.clauseUid }, body: clause.body, original: saved?.docx as Uint8Array | undefined };
}

export const GET = protect("contract", async (request: Request, context: RouteContext<{ id: string; findingId: string }>) => {
  const { id, findingId } = await context.params;
  const params = new URL(request.url).searchParams;
  const { contract, version, finding, body, original, anchor } = target(id, findingId, params.get("versionId") ?? "");
  const choices = params.get("choices") ?? "";
  if (!/^[arp]*$/.test(choices)) throw new HttpError(400, "无效的修订选择");
  const bytes = original ?? (await exportDocument("docx-clean", contractAtVersion(contract, version), version, [], [], [])).body;
  if (typeof bytes === "string") throw new HttpError(422, "无法生成 Word 文档");
  const { file, edits, preserveLayout } = await renderWordReview(bytes, body, finding.suggestion, choices, !!original, anchor);
  if (params.get("includeEdits") === "1") {
    const result = new FormData();
    result.set("document", new Blob([new Uint8Array(file)]), "review.docx");
    result.set("review", JSON.stringify({ edits, preserveLayout, suggestion: finding.suggestion }));
    return new Response(result, { headers: { "Cache-Control": "no-store" } });
  }
  return new Response(new Uint8Array(file), { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "Cache-Control": "no-store",
  } });
});

function handlePATCH(request: Request, context: RouteContext<{ id: string; findingId: string }>): Promise<Response> {
  return respond(async () => {
    const { id, findingId } = await context.params;
    const input = await readJson(request, schema);
    const snapshot = input.applySuggestion ? target(id, findingId, input.baseVersionId!) : undefined;
    if (input.choices && (!snapshot || !input.choices.includes("a") || snapshot.finding.suggestion !== input.expectedSuggestion))
      throw new HttpError(409, "审查建议已变化，请刷新核对");
    const rendered = snapshot?.original ? await renderWordReview(snapshot.original, snapshot.body,
      snapshot.finding.suggestion, input.choices ?? "all", true, snapshot.anchor) : undefined;
    const docx = rendered?.file;
    let replacement = rendered?.replacement ?? snapshot?.finding.suggestion;
    if (input.choices && snapshot && !rendered) {
      const edits = reviewEdits(snapshot.body, snapshot.finding.suggestion);
      if (input.choices.length !== edits.length) throw new HttpError(422, "修订数量不匹配");
      replacement = snapshot.body;
      for (let i = edits.length - 1; i >= 0; i--) {
        const edit = edits[i];
        if (input.choices[i] === "a") replacement = replacement.slice(0, edit.start) + edit.added +
          replacement.slice(edit.start + edit.removed.length);
      }
    }
    if (snapshot && !replacement?.trim()) throw new HttpError(422, "条款正文不能为空");
    if (rendered && !rendered.edits.length) throw new HttpError(422, "建议仅涉及受保护的版式边界，正文未修改");
    return transaction(getDb(), () => {
      const contract = contractById(id);
      ensureEditable(contract);
      if (input.baseVersionId && input.baseVersionId !== contract.currentVersionId) throw new HttpError(409, "合同版本已更新");
      const finding = findingsFor(contract.currentVersionId).find(item => item.id === findingId);
      if (!finding) throw new HttpError(404, "当前版本没有此风险项");
      if (input.applySuggestion && (!finding.suggestion.trim() || !finding.excerptGrounded)) {
        throw new HttpError(422, "当前风险项没有可应用的已溯源建议");
      }
      if (input.expectedSuggestion !== undefined && (finding.status !== "pending" || input.expectedSuggestion !== finding.suggestion))
        throw new HttpError(409, "审查建议已更新，请刷新核对");
      if (snapshot && encode(snapshot.finding) !== encode(finding)) throw new HttpError(409, "审查建议已更新");
      const partial = input.choices?.includes("r");
      const ignoreReason = input.status === "ignored" ? input.ignoreReason : undefined;
      if (input.status === "ignored" && finding.riskLevel === "high" && !ignoreReason)
        throw new HttpError(422, "忽略高风险须填写理由");
      const updated = { ...finding, ignoreReason, status: input.status, decidedBy: preferences().name, decidedAt: now() };
      const revision = input.applySuggestion ? applyChanges(id, input.baseVersionId!,
        [{ clauseUid: finding.clauseUid, body: replacement! }], "manual_edit", partial ? "部分采纳审查建议" : "采纳审查建议", partial ? undefined : updated) : undefined;
      const applied = !!revision && revision.version.id !== finding.versionId;
      if (docx && revision && applied)
        getDb().prepare("INSERT INTO contract_documents VALUES (?, ?)").run(revision.version.id, docx);
      if (!applied) {
        getDb().prepare("UPDATE review_findings SET status = ?, data = ? WHERE id = ?")
          .run(updated.status, encode(updated), findingId);
      }
      const currentFindings = applied ? findingsFor(revision.version.id) : findingsFor(finding.versionId);
      audit(id, input.status === "accepted" ? "finding_accepted" : "finding_ignored", {
        findingId, choices: input.choices, ignoreReason, clauseUid: finding.clauseUid, versionId: revision?.version.id ?? finding.versionId,
      });
      return Response.json({ ...revision, finding: updated, findings: currentFindings });
    });
  });
}

export const PATCH = protect("contract-edit", handlePATCH);
