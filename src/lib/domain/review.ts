import { contractById, ensureEditable, findingsFor, versionById } from "@/lib/domain/contracts";
import { getDb } from "@/lib/db/client";
import { HttpError } from "@/lib/http";
import { LLMClient } from "@/lib/ai/llm";
import { routeIntent, type RouteContext } from "@/lib/ai/retrieval";
import { audit, encode, id, insertFinding, now } from "@/lib/db/store";
import type { CitationItem, ContractRecord } from "@/lib/types";

export async function prepareReview(contract: ContractRecord, options: Partial<RouteContext> = {}) {
  ensureEditable(contract);
  const version = versionById(contract.id, contract.currentVersionId);
  const scope = { category: options.category ?? contract.category, stance: options.stance ?? contract.stance };
  const query = version.clauses.map(clause => clause.title).join(" ") || contract.title;
  const routed = routeIntent(query, scope, "playbook_review");
  const client = new LLMClient();
  const outputs = await client.review(version.clauses, routed.rules, routed.knowledge, scope.stance, contract.meta);
  const citations: CitationItem[] = [...routed.knowledge];
  const findings = outputs.map(output => {
    const clause = version.clauses.find(item => item.clauseUid === output.clauseUid)!;
    const rule = routed.rules.find(item => item.id === output.ruleId)!;
    citations.push({ sourceType: "clause", id: clause.clauseUid, title: clause.title,
      excerpt: output.originalExcerpt, grounded: output.excerptGrounded });
    return { ...output, clauseTitle: clause.title, ruleRef: `${rule.kbName} · ${rule.dimension}` };
  });
  for (const rule of routed.rules.filter(rule => findings.some(finding => finding.ruleId === rule.id))) {
    citations.push({ sourceType: "playbook", id: rule.id, title: rule.dimension, excerpt: rule.standardPosition, grounded: true });
  }
  return { contractId: contract.id, version, ...scope, findings, citations, engineMode: client.engineMode };
}

/** Persists a completed review only when its target snapshot is still current. */
export function persistReview(review: Awaited<ReturnType<typeof prepareReview>>) {
  const contract = contractById(review.contractId);
  ensureEditable(contract);
  if (contract.currentVersionId !== review.version.id) throw new HttpError(409, "审查期间合同版本已更新", {
    baseVersion: review.version, currentVersion: versionById(contract.id, contract.currentVersionId),
  });
  const existing = findingsFor(review.version.id);
  const retained = new Set<string>();
  const findings = review.findings.map(output => {
    const prior = existing.find(finding => !retained.has(finding.id) && finding.clauseUid === output.clauseUid &&
      (finding.ruleId === output.ruleId || !finding.ruleId && finding.riskLevel === output.riskLevel));
    if (prior) retained.add(prior.id);
    if (prior?.riskLevel === "high" && prior.status === "pending" && output.riskLevel !== "high") {
      return prior;
    }
    const sameFinding = prior && prior.ruleId === output.ruleId && prior.riskLevel === output.riskLevel &&
      prior.originalExcerpt === output.originalExcerpt && prior.excerptGrounded === output.excerptGrounded &&
      prior.suggestion === output.suggestion;
    const finding = {
      ...output, id: prior?.id ?? id(), contractId: contract.id, versionId: review.version.id,
      status: sameFinding ? prior.status : "pending" as const, decidedBy: sameFinding ? prior.decidedBy : null,
      decidedAt: sameFinding ? prior.decidedAt : null, createdAt: prior?.createdAt ?? now(),
    };
    if (prior) getDb().prepare("UPDATE review_findings SET risk_level = ?, status = ?, data = ? WHERE id = ?")
      .run(finding.riskLevel, finding.status, encode(finding), finding.id);
    else insertFinding(getDb(), finding);
    return finding;
  });
  for (const prior of existing) {
    if (!retained.has(prior.id) && prior.riskLevel !== "high" && prior.status === "pending") {
      getDb().prepare("DELETE FROM review_findings WHERE id = ?").run(prior.id);
    }
  }
  audit(contract.id, "playbook_review", {
    versionId: review.version.id, stance: review.stance, category: review.category,
    engineMode: review.engineMode, findingIds: findings.map(finding => finding.id),
  }, undefined, "ai");
  return { ...review, findings, currentFindings: findingsFor(review.version.id) };
}
