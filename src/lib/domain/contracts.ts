import { z } from "zod";
import { sanitizeRichHtml } from "@/lib/documents/rich-text";
import { getDb, transaction } from "@/lib/db/client";
import { diffClauses } from "@/lib/documents/diff";
import { HttpError, category, nonempty, stance } from "@/lib/http";
import { locateExcerpt } from "@/lib/ai/llm";
import { libraries } from "@/lib/db/seed-knowledge";
import { audit, encode, id, insertContract, insertFinding, insertVersion, now, preferences, rows } from "@/lib/db/store";
import type { AuditEventRecord, ContractClause, ContractRecord, ContractVersionRecord, ReviewFindingRecord } from "@/lib/types";

export const contractInput = z.object({
  title: nonempty, text: z.string().optional(), counterparty: z.string().default(""),
  category: category.default("other"), stance: stance.optional(),
  meta: z.object({ code: z.string().optional(), partyA: z.string().optional(), partyB: z.string().optional() }).optional(),
});

export const changesInput = z.array(z.object({
  clauseUid: nonempty,
  body: z.string().refine(value => !!value.trim()),
  richHtml: z.string().max(100_000).optional(),
})).min(1)
  .refine(changes => new Set(changes.map(change => change.clauseUid)).size === changes.length, "条款标识不得重复");
export type ClauseChange = z.infer<typeof changesInput>[number];

export function contractById(contractId: string): ContractRecord {
  const contract = rows<ContractRecord>("SELECT data FROM contracts WHERE id = ?", contractId)[0];
  if (!contract) throw new HttpError(404, "合同不存在");
  return contract;
}

export function versionsFor(contractId: string): ContractVersionRecord[] {
  return rows("SELECT data FROM contract_versions WHERE contract_id = ? ORDER BY version_number DESC", contractId);
}

export function versionById(contractId: string, versionId: string): ContractVersionRecord {
  const version = rows<ContractVersionRecord>("SELECT data FROM contract_versions WHERE contract_id = ? AND id = ?", contractId, versionId)[0];
  if (!version) throw new HttpError(404, "合同版本不存在");
  return version;
}

export function findingsFor(versionId: string): ReviewFindingRecord[] {
  return rows("SELECT data FROM review_findings WHERE version_id = ? ORDER BY rowid", versionId);
}

export function auditFor(contractId: string): AuditEventRecord[] {
  return rows("SELECT data FROM audit_events WHERE contract_id = ? ORDER BY rowid DESC", contractId);
}

export function buildContractSummary(
  contract: ContractRecord,
  version?: ContractVersionRecord,
  findings: ReviewFindingRecord[] = [],
  hasReviewAudit = false,
): ContractRecord {
  const total = findings.length;
  const resolved = findings.filter(item => item.status !== "pending").length;
  const pendingHigh = findings.filter(item => item.riskLevel === "high" && item.status === "pending").length;
  const completionPct = contract.submitted
    ? 100
    : total > 0
      ? Math.round((resolved / total) * 100)
      : 0;
  const reviewed = Boolean(contract.submitted || findings.length > 0 || hasReviewAudit);
  const previewClauses = (version?.clauses ?? []).slice(0, 3).map(clause => ({
    clauseNumber: clause.clauseNumber,
    title: clause.title,
    body: clause.body.length > 90 ? `${clause.body.slice(0, 90)}…` : clause.body,
  }));
  return {
    ...contract,
    previewClauses,
    reviewStats: { total, resolved, pendingHigh, completionPct, reviewed },
  };
}

export function listContractSummaries(filters?: { status?: string | null; riskLevel?: string | null }): ContractRecord[] {
  const status = filters?.status;
  const riskLevel = filters?.riskLevel;
  const contracts = rows<ContractRecord>("SELECT data FROM contracts ORDER BY rowid").filter(contract => {
    if (status === "locked" && contract.submitted === false) return false;
    if (status === "draft" && contract.submitted) return false;
    return true;
  });
  if (contracts.length === 0) return [];

  const versionIds = [...new Set(contracts.map(contract => contract.currentVersionId).filter(Boolean))];
  const versionsById = new Map<string, ContractVersionRecord>();
  const findingsByVersionId = new Map<string, ReviewFindingRecord[]>();

  if (versionIds.length > 0) {
    const placeholders = versionIds.map(() => "?").join(", ");
    const versions = rows<ContractVersionRecord>(
      `SELECT data FROM contract_versions WHERE id IN (${placeholders})`,
      ...versionIds,
    );
    for (const version of versions) {
      versionsById.set(version.id, version);
    }

    const findings = rows<ReviewFindingRecord>(
      `SELECT data FROM review_findings WHERE version_id IN (${placeholders}) ORDER BY rowid`,
      ...versionIds,
    );
    for (const finding of findings) {
      const bucket = findingsByVersionId.get(finding.versionId);
      if (bucket) bucket.push(finding);
      else findingsByVersionId.set(finding.versionId, [finding]);
    }
  }

  const contractIds = contracts.map(contract => contract.id);
  const reviewedContractIds = new Set<string>();
  const contractPlaceholders = contractIds.map(() => "?").join(", ");
  const reviewAuditRows = getDb()
    .prepare(
      `SELECT DISTINCT contract_id FROM audit_events WHERE contract_id IN (${contractPlaceholders}) AND action IN ('playbook_review', 'review')`,
    )
    .all(...contractIds);
  for (const row of reviewAuditRows) {
    if (row.contract_id) reviewedContractIds.add(String(row.contract_id));
  }

  const summaries: ContractRecord[] = [];
  for (const contract of contracts) {
    const candidateVersion = versionsById.get(contract.currentVersionId);
    const version = candidateVersion?.contractId === contract.id ? candidateVersion : undefined;
    const findings = version ? (findingsByVersionId.get(version.id) ?? []) : [];
    if (riskLevel && !findings.some(item => item.riskLevel === riskLevel)) continue;
    summaries.push(buildContractSummary(contract, version, findings, reviewedContractIds.has(contract.id)));
  }
  return summaries;
}

export function deleteContract(contractId: string): { deletedId: string } {
  const contract = contractById(contractId);
  if (contract.submitted) {
    throw new HttpError(409, "已出具意见并锁定的合同受合规审计保护，禁止直接删除");
  }
  const db = getDb();
  return transaction(db, () => {
    const linkedConvs = rows<{ id: string; contractId: string | null }>(
      "SELECT data FROM conversations WHERE contract_id = ?",
      contractId,
    );
    for (const conv of linkedConvs) {
      db.prepare("UPDATE conversations SET contract_id = NULL, data = ? WHERE id = ?")
        .run(encode({ ...conv, contractId: null }), conv.id);
    }
    db.prepare("DELETE FROM review_findings WHERE contract_id = ?").run(contractId);
    db.prepare("DELETE FROM audit_events WHERE contract_id = ?").run(contractId);
    db.prepare("UPDATE contract_versions SET parent_version_id = NULL WHERE contract_id = ?").run(contractId);
    db.prepare("DELETE FROM contract_versions WHERE contract_id = ?").run(contractId);
    db.prepare("DELETE FROM contracts WHERE id = ?").run(contractId);
    return { deletedId: contractId };
  });
}

export function contractDetail(contractId: string, baseVersionId?: string, versionId?: string) {
  const contract = contractById(contractId);
  const versions = versionsFor(contractId);
  const version = versionById(contractId, versionId ?? contract.currentVersionId);
  const base = baseVersionId ? versionById(contractId, baseVersionId) : versions.find(item => item.id === version.parentVersionId);
  return { contract, version, versions, findings: findingsFor(version.id), auditEvents: auditFor(contractId),
    diffs: diffClauses(base?.clauses, version.clauses), diffBaseVersionId: base?.id ?? null };
}

export function createContract(input: z.infer<typeof contractInput>, clauses: ContractClause[], sourceFilename?: string) {
  if (!clauses.some(clause => clause.body)) throw new HttpError(422, "文档没有可导入的正文");
  return transaction(getDb(), () => {
    const actor = preferences();
    const createdAt = now();
    const contractId = id();
    const version: ContractVersionRecord = {
      id: id(), contractId, versionLabel: "v1.0", versionNumber: 1, parentVersionId: null, actor: actor.name,
      source: "import", summary: "导入合同", focusClauseUid: null, clauses, createdAt,
    };
    const library = libraries[input.category === "labor" ? 0 : input.category === "dpa" ? 2 : input.category === "other" ? 3 : 1];
    const contract: ContractRecord = {
      id: contractId, title: input.title, counterparty: input.counterparty, category: input.category, stance: input.stance ?? actor.stance,
      owner: actor.name, kbId: library.id, kbTitle: library.name, dueLabel: "", submitted: false, hasUnconfirmedEdits: false,
      currentVersionId: version.id, currentVersionLabel: version.versionLabel, meta: { ...input.meta, sourceFilename },
      createdAt, updatedAt: createdAt,
    };
    insertContract(getDb(), contract);
    insertVersion(getDb(), version);
    audit(contractId, "import", { sourceFilename }, { versionLabel: version.versionLabel, clauseUid: null });
    return { contract: buildContractSummary(contract, version, [], false), version };
  });
}

export function ensureEditable(contract: ContractRecord): void {
  if (contract.submitted) throw new HttpError(409, "合同已锁定");
}

export function updateContract(contract: ContractRecord, confirmedVersionId?: string): void {
  getDb().prepare(`UPDATE contracts SET current_version_id = ?, data = ?,
    confirmed_version_id = COALESCE(?, confirmed_version_id) WHERE id = ?`)
    .run(contract.currentVersionId, encode(contract), confirmedVersionId ?? null, contract.id);
}

/** The caller keeps the read, lock check and writes within one synchronous transaction. */
export function applyChanges(contractId: string, baseVersionId: string, changes: ClauseChange[],
  source: "manual_edit" | "ai_revision", summary: string, acceptedFinding?: ReviewFindingRecord) {
  const db = getDb();
  const contract = contractById(contractId);
  ensureEditable(contract);
  const base = versionById(contractId, baseVersionId);
  const current = versionById(contractId, contract.currentVersionId);
  const versions = versionsFor(contractId);
  const byId = new Map(versions.map(version => [version.id, version]));
  const targets = new Map(changes.map(change => [change.clauseUid, change]));
  const baseClauses = new Map(base.clauses.map(clause => [clause.clauseUid, clause]));
  if (changes.some(change => !baseClauses.has(change.clauseUid))) throw new HttpError(422, "目标条款不存在");

  let cursor: ContractVersionRecord | undefined = current;
  const conflicts = new Set<string>();
  while (cursor && cursor.id !== base.id) {
    const parent: ContractVersionRecord | undefined = cursor.parentVersionId ? byId.get(cursor.parentVersionId) : undefined;
    const childByUid = new Map(cursor.clauses.map(clause => [clause.clauseUid, JSON.stringify(clause)]));
    const parentByUid = new Map(parent?.clauses.map(clause => [clause.clauseUid, JSON.stringify(clause)]));
    for (const uid of targets.keys()) if (parentByUid.get(uid) !== childByUid.get(uid)) conflicts.add(uid);
    cursor = parent;
  }
  if (!cursor || conflicts.size) throw new HttpError(409, "合同版本冲突", {
    conflictingClauseUids: cursor ? [...conflicts] : [...targets.keys()], baseVersion: base, currentVersion: current,
  });
  const modified = new Set<string>();
  const bodyChanges = new Set<string>();
  const clauses = current.clauses.map(clause => {
    const change = targets.get(clause.clauseUid);
    if (!change) return clause;
    const richHtml = source === "manual_edit" && change.richHtml !== undefined
      ? sanitizeRichHtml(change.richHtml) : undefined;
    if (change.body === clause.body && (richHtml === undefined || richHtml === (clause.richHtml ?? ""))) return clause;
    if (change.body !== clause.body) bodyChanges.add(clause.clauseUid);
    modified.add(clause.clauseUid);
    return { ...clause, body: change.body, richHtml: richHtml || undefined };
  });
  if (!modified.size) return { contract, version: current, diffs: diffClauses(undefined, current.clauses) };
  const versionNumber = versions[0].versionNumber + 1;
  const version: ContractVersionRecord = {
    id: id(), contractId, parentVersionId: current.id, versionNumber, versionLabel: `v1.${versionNumber - 1}`,
    actor: source === "ai_revision" ? "EchoAI" : preferences().name, source, summary,
    focusClauseUid: modified.values().next().value ?? null, clauses, createdAt: now(),
  };
  insertVersion(db, version);
  for (const finding of findingsFor(current.id)) {
    const touched = bodyChanges.has(finding.clauseUid);
    const appliedFinding = finding.id === acceptedFinding?.id ? acceptedFinding : undefined;
    if (touched && finding.riskLevel !== "high" && !appliedFinding) continue;
    const clause = clauses.find(item => item.clauseUid === finding.clauseUid)!;
    const excerptRange = locateExcerpt(clause.body, finding.originalExcerpt);
    insertFinding(db, {
      ...(appliedFinding ?? finding), id: id(), versionId: version.id, excerptGrounded: !!excerptRange, excerptRange,
      ...(touched ? { suggestion: "", warnings: [] } : {}),
      ...(touched && !appliedFinding ? { status: "pending", decidedBy: null, decidedAt: null } : {}),
    });
  }
  const updated = { ...contract, currentVersionId: version.id, currentVersionLabel: version.versionLabel,
    hasUnconfirmedEdits: true, updatedAt: version.createdAt };
  updateContract(updated);
  audit(contractId, source, { baseVersionId, versionId: version.id, changedClauseUids: [...modified], summary },
    { versionLabel: version.versionLabel, clauseUid: version.focusClauseUid }, source === "ai_revision" ? "ai" : "user");
  return { contract: updated, version, diffs: diffClauses(current.clauses, clauses) };
}
