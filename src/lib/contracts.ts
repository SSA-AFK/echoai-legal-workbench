import { z } from "zod";
import { getDb, transaction } from "./db";
import { diffClauses } from "./diff";
import { HttpError, category, nonempty, stance } from "./http";
import { locateExcerpt } from "./llm";
import { libraries } from "./seed-knowledge";
import { audit, encode, id, insertContract, insertFinding, insertVersion, now, preferences, rows } from "./store";
import type { AuditEventRecord, ContractClause, ContractRecord, ContractVersionRecord, ReviewFindingRecord } from "./types";

export const contractInput = z.object({
  title: nonempty, text: z.string().optional(), counterparty: z.string().default(""),
  category: category.default("other"), stance: stance.optional(),
  meta: z.object({ code: z.string().optional(), partyA: z.string().optional(), partyB: z.string().optional() }).optional(),
});

export const changesInput = z.array(z.object({ clauseUid: nonempty, body: z.string().refine(value => !!value.trim()) })).min(1)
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
    return { contract, version };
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
  const targets = new Map(changes.map(change => [change.clauseUid, change.body]));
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
  const clauses = current.clauses.map(clause => {
    const body = targets.get(clause.clauseUid);
    if (body === undefined || body === clause.body) return clause;
    modified.add(clause.clauseUid);
    return { ...clause, body, richHtml: undefined };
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
    const touched = modified.has(finding.clauseUid);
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
