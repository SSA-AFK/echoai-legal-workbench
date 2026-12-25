import { identity } from "@/lib/auth/context";
import { allowedContracts } from "@/lib/auth/guard";
import { z } from "zod";
import { sanitizeRichHtml } from "@/lib/documents/rich-text";
import { cachedByDomain, deepFreeze, lruGet, lruSet, prepareCached } from "@/lib/db/cache";
import { ensureDocumentStorage, getDb, transaction } from "@/lib/db/client";
import { diffClauses } from "@/lib/documents/diff";
import { HttpError, category, nonempty, stance } from "@/lib/http";
import { locateExcerpt } from "@/lib/ai/llm";
import { libraries } from "@/lib/knowledge/libraries";
import { richBody } from "@/lib/documents/rich-blocks";
import { audit, encode, id, insertContract, insertFinding, insertVersion, now, preferences, rows } from "@/lib/db/store";
import type { DatabaseSync } from "node:sqlite";
import type { AuditEventRecord, ContractClause, ContractRecord, ContractVersionRecord, ReviewFindingRecord } from "@/lib/types";

export const contractInput = z.object({
  title: nonempty, text: z.string().optional(), counterparty: z.string().default(""),
  category: category.default("other"), stance: stance.optional(),
  meta: z.object({ code: z.string().optional(), partyA: z.string().optional(), partyB: z.string().optional() }).optional(),
});

const clauseInput = z.object({
  clauseUid: nonempty,
  body: z.string().refine(value => !!value.trim()),
  richHtml: z.string().max(100_000).optional(),
});
export type ClauseChange = z.infer<typeof clauseInput>;
const fieldInput = z.object({
  field: z.string().regex(/^(title|code|party[AB](Code|Addr|Rep)?|signPlace|signDate|preamble|feeTableTitle|feeTotal|feeRows:\d+:(item|spec|amount)|attachment:\d+|heading:.+)$/),
  body: z.string().max(20000),
}).strict();
export const changesInput = z.array(z.union([fieldInput, clauseInput])).min(1)
  .refine(changes => new Set(changes.map(change => "field" in change ? "field:" + change.field : "clause:" + change.clauseUid)).size === changes.length, "修改项不得重复");

export function contractAtVersion(contract: ContractRecord, version: ContractVersionRecord) {
  const header = version.header ?? contract.originalHeader;
  return header ? { ...contract, ...header } : contract;
}

const MAX_PARSED_VERSIONS = 512;

function getVersionCache(db: DatabaseSync): Map<string, ContractVersionRecord> | null {
  if (db.isTransaction) return null;
  return cachedByDomain<Map<string, ContractVersionRecord>>(db, "versions_mut", "parsed_versions", () => new Map());
}

function clausesEqual(a: ContractClause | undefined, b: ContractClause | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.clauseUid === b.clauseUid &&
    a.clauseNumber === b.clauseNumber &&
    a.title === b.title &&
    a.body === b.body &&
    a.orderIndex === b.orderIndex &&
    (a.richHtml ?? "") === (b.richHtml ?? "");
}

const CONTRACT_BY_ID_SQL = "SELECT data FROM contracts WHERE id = ?";
const VERSION_IDS_FOR_CONTRACT_SQL = "SELECT id FROM contract_versions WHERE contract_id = ? ORDER BY version_number DESC";
const VERSION_BY_ID_SQL = "SELECT data FROM contract_versions WHERE contract_id = ? AND id = ?";
const MAX_VERSION_NUMBER_SQL = "SELECT MAX(version_number) AS max_num FROM contract_versions WHERE contract_id = ?";
const FINDINGS_FOR_VERSION_SQL = "SELECT data FROM review_findings WHERE version_id = ? ORDER BY rowid";
const AUDIT_FOR_CONTRACT_SQL = "SELECT data FROM audit_events WHERE contract_id = ? ORDER BY rowid DESC";

export function contractById(contractId: string): ContractRecord {
  const row = prepareCached(getDb(), CONTRACT_BY_ID_SQL).get(contractId) as { data: string } | undefined;
  if (!row) throw new HttpError(404, "合同不存在");
  return JSON.parse(String(row.data)) as ContractRecord;
}

export function versionsFor(contractId: string): ContractVersionRecord[] {
  const db = getDb();
  const cache = getVersionCache(db);
  if (!cache) {
    return rows<ContractVersionRecord>(
      "SELECT data FROM contract_versions WHERE contract_id = ? ORDER BY version_number DESC",
      contractId
    );
  }
  const idRows = prepareCached(db, VERSION_IDS_FOR_CONTRACT_SQL).all(contractId) as Array<{ id: string }>;
  if (idRows.length === 0) return [];

  const result: Array<ContractVersionRecord | undefined> = new Array(idRows.length);
  const missingIds: string[] = [];
  const missingIndices: number[] = [];

  for (let i = 0; i < idRows.length; i++) {
    const vid = String(idRows[i].id);
    const hit = lruGet(cache, vid);
    if (hit && hit.contractId === contractId) {
      result[i] = hit;
    } else {
      missingIds.push(vid);
      missingIndices.push(i);
    }
  }

  if (missingIds.length > 0) {
    const fetchedById = new Map<string, ContractVersionRecord>();
    if (missingIds.length === 1) {
      const row = prepareCached(db, VERSION_BY_ID_SQL).get(contractId, missingIds[0]) as { data: string } | undefined;
      if (row) {
        const parsed = deepFreeze(JSON.parse(String(row.data)) as ContractVersionRecord);
        fetchedById.set(parsed.id, parsed);
        lruSet(cache, parsed.id, parsed, MAX_PARSED_VERSIONS);
      }
    } else {
      const placeholders = missingIds.map(() => "?").join(", ");
      const fetched = db
        .prepare(`SELECT id, data FROM contract_versions WHERE contract_id = ? AND id IN (${placeholders})`)
        .all(contractId, ...missingIds) as Array<{ id: string; data: string }>;
      for (const row of fetched) {
        const parsed = deepFreeze(JSON.parse(String(row.data)) as ContractVersionRecord);
        fetchedById.set(parsed.id, parsed);
        lruSet(cache, parsed.id, parsed, MAX_PARSED_VERSIONS);
      }
    }
    for (let i = 0; i < missingIds.length; i++) {
      result[missingIndices[i]] = fetchedById.get(missingIds[i]);
    }
  }

  return result.filter((v): v is ContractVersionRecord => v !== undefined);
}

export function versionById(contractId: string, versionId: string): ContractVersionRecord {
  const db = getDb();
  const cache = getVersionCache(db);
  if (cache) {
    const hit = lruGet(cache, versionId);
    if (hit && hit.contractId === contractId) {
      const exists = prepareCached(db, "SELECT 1 FROM contract_versions WHERE contract_id = ? AND id = ?").get(contractId, versionId);
      if (exists) return hit;
      cache.delete(versionId);
    }
  }
  const row = prepareCached(db, VERSION_BY_ID_SQL).get(contractId, versionId) as { data: string } | undefined;
  if (!row) throw new HttpError(404, "合同版本不存在");
  const parsed = JSON.parse(String(row.data)) as ContractVersionRecord;
  if (cache) {
    deepFreeze(parsed);
    lruSet(cache, parsed.id, parsed, MAX_PARSED_VERSIONS);
  }
  return parsed;
}

export function findingsFor(versionId: string): ReviewFindingRecord[] {
  return rows(FINDINGS_FOR_VERSION_SQL, versionId);
}

export function auditFor(contractId: string): AuditEventRecord[] {
  return rows(AUDIT_FOR_CONTRACT_SQL, contractId);
}

export function buildContractSummary(
  contract: ContractRecord,
  version?: ContractVersionRecord,
  findings: ReviewFindingRecord[] = [],
): ContractRecord {
  const total = findings.length;
  let resolved = 0;
  let pendingHigh = 0;
  for (let i = 0; i < findings.length; i++) {
    const item = findings[i];
    if (item.status !== "pending") resolved++;
    else if (item.riskLevel === "high") pendingHigh++;
  }
  const reviewed = contract.submitted || contract.reviewedVersionId === contract.currentVersionId;
  const completionPct = !reviewed ? 0
    : contract.submitted || !total ? 100 : Math.round((resolved / total) * 100);
  const clauses = version?.clauses ?? [];
  const previewLen = Math.min(3, clauses.length);
  const previewClauses = new Array(previewLen);
  for (let i = 0; i < previewLen; i++) {
    const clause = clauses[i];
    previewClauses[i] = {
      clauseNumber: clause.clauseNumber,
      title: clause.title,
      body: clause.body.length > 90 ? `${clause.body.slice(0, 90)}…` : clause.body,
    };
  }
  return {
    ...contract,
    previewClauses,
    reviewStats: { total, resolved, pendingHigh, completionPct, reviewed },
  };
}

interface SummaryIndexEntry {
  summary: ContractRecord;
  riskLevels: Set<string>;
}

function getContractSummaryIndex(): SummaryIndexEntry[] {
  const db = getDb();
  return cachedByDomain<SummaryIndexEntry[]>(db, "contracts", "contract_summaries_index", () => {
    const contracts = rows<ContractRecord>("SELECT data FROM contracts ORDER BY rowid");
    if (contracts.length === 0) return [];

    const versionIds = [...new Set(contracts.map(contract => contract.currentVersionId).filter(Boolean))];
    const versionsById = new Map<string, ContractVersionRecord>();
    const findingsByVersionId = new Map<string, ReviewFindingRecord[]>();

    if (versionIds.length > 0) {
      const cache = getVersionCache(db);
      const missingVersionIds: string[] = [];
      for (const vid of versionIds) {
        const hit = cache ? lruGet(cache, vid) : undefined;
        if (hit) versionsById.set(vid, hit);
        else missingVersionIds.push(vid);
      }
      if (missingVersionIds.length > 0) {
        const placeholders = missingVersionIds.map(() => "?").join(", ");
        const fetched = db
          .prepare(`SELECT data FROM contract_versions WHERE id IN (${placeholders})`)
          .all(...missingVersionIds) as Array<{ data: string }>;
        for (const row of fetched) {
          const version = JSON.parse(String(row.data)) as ContractVersionRecord;
          versionsById.set(version.id, version);
          if (cache) {
            deepFreeze(version);
            lruSet(cache, version.id, version, MAX_PARSED_VERSIONS);
          }
        }
      }

      const placeholders = versionIds.map(() => "?").join(", ");
      const findings = db
        .prepare(`SELECT data FROM review_findings WHERE version_id IN (${placeholders}) ORDER BY rowid`)
        .all(...versionIds) as Array<{ data: string }>;
      for (const row of findings) {
        const finding = JSON.parse(String(row.data)) as ReviewFindingRecord;
        const bucket = findingsByVersionId.get(finding.versionId);
        if (bucket) bucket.push(finding);
        else findingsByVersionId.set(finding.versionId, [finding]);
      }
    }

    const entries: SummaryIndexEntry[] = [];
    for (const contract of contracts) {
      const candidateVersion = versionsById.get(contract.currentVersionId);
      const version = candidateVersion?.contractId === contract.id ? candidateVersion : undefined;
      const findings = version ? (findingsByVersionId.get(version.id) ?? []) : [];
      const riskLevels = new Set<string>();
      for (const f of findings) riskLevels.add(f.riskLevel);
      entries.push({
        summary: deepFreeze(buildContractSummary(contract, version, findings)),
        riskLevels,
      });
    }
    return entries;
  });
}

export function listContractSummaries(filters?: { status?: string | null; riskLevel?: string | null }): ContractRecord[] {
  const status = filters?.status;
  const riskLevel = filters?.riskLevel;
  const entries = getContractSummaryIndex();
  const summaries: ContractRecord[] = [];
  const allowed = identity.getStore() ? allowedContracts() : null;
  for (const entry of entries) {
    if (allowed && !allowed.has(entry.summary.id)) continue;
    if (status === "locked" && entry.summary.submitted === false) continue;
    if (status === "draft" && entry.summary.submitted) continue;
    if (riskLevel && !entry.riskLevels.has(riskLevel)) continue;
    summaries.push(entry.summary);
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
    const updateConv = prepareCached(db, "UPDATE conversations SET contract_id = NULL, data = ? WHERE id = ?");
    for (const conv of linkedConvs) {
      updateConv.run(encode({ ...conv, contractId: null }), conv.id);
    }
    prepareCached(db, "DELETE FROM review_findings WHERE contract_id = ?").run(contractId);
    prepareCached(db, "DELETE FROM audit_events WHERE contract_id = ?").run(contractId);
    prepareCached(db, "UPDATE contract_versions SET parent_version_id = NULL WHERE contract_id = ?").run(contractId);
    prepareCached(db, "DELETE FROM contract_versions WHERE contract_id = ?").run(contractId);
    prepareCached(db, "DELETE FROM contracts WHERE id = ?").run(contractId);
    return { deletedId: contractId };
  });
}

export function contractDetail(contractId: string, baseVersionId?: string, versionId?: string) {
  const db = getDb();
  const cacheKey = JSON.stringify(["contract_detail", contractId, baseVersionId ?? null, versionId ?? null]);
  return cachedByDomain(db, "contracts", cacheKey, () => {
    const contract = contractById(contractId);
    const versions = versionsFor(contractId);
    const byId = new Map<string, ContractVersionRecord>();
    for (const item of versions) byId.set(item.id, item);

    const targetVersionId = versionId ?? contract.currentVersionId;
    const version = byId.get(targetVersionId);
    if (!version) throw new HttpError(404, "合同版本不存在");

    let base: ContractVersionRecord | undefined;
    if (baseVersionId !== undefined) {
      base = byId.get(baseVersionId);
      if (!base) throw new HttpError(404, "合同版本不存在");
    } else if (version.parentVersionId) {
      base = byId.get(version.parentVersionId);
    }

    return deepFreeze({
      contract: contractAtVersion(contract, version),
      version,
      versions,
      findings: findingsFor(version.id),
      auditEvents: auditFor(contractId),
      diffs: diffClauses(base?.clauses, version.clauses),
      diffBaseVersionId: base?.id ?? null,
    });
  });
}

export function createContract(input: z.infer<typeof contractInput>, clauses: ContractClause[], sourceFilename?: string, docx?: Uint8Array) {
  if (!clauses.some(clause => clause.body)) throw new HttpError(422, "文档没有可导入的正文");
  return transaction(getDb(), () => {
    const db = getDb();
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
    insertContract(db, contract);
    insertVersion(db, version);
    if (docx) {
      ensureDocumentStorage(db);
      db.prepare("INSERT INTO contract_documents VALUES (?, ?)").run(version.id, docx);
    }
    const user = identity.getStore();
    if (user && user.role !== "demo") {
      getDb().prepare("INSERT INTO access_rights(contract, uid, owner, access_level) VALUES(?,?,1,'owner')").run(contractId, user.uid);
    }
    audit(contractId, "import", { sourceFilename }, { versionLabel: version.versionLabel, clauseUid: null });
    return { contract: buildContractSummary(contract, version, []), version };
  });
}

export function ensureEditable(contract: ContractRecord): void {
  if (contract.submitted) throw new HttpError(409, "合同已锁定");
}

const UPDATE_CONTRACT_SQL = `UPDATE contracts SET current_version_id = ?, data = ?,
  confirmed_version_id = COALESCE(?, confirmed_version_id) WHERE id = ?`;

export function updateContract(contract: ContractRecord, confirmedVersionId?: string): void {
  prepareCached(getDb(), UPDATE_CONTRACT_SQL)
    .run(contract.currentVersionId, encode(contract), confirmedVersionId ?? null, contract.id);
}

/** The caller keeps the read, lock check and writes within one synchronous transaction. */
export function applyChanges(contractId: string, baseVersionId: string, changes: z.infer<typeof changesInput>,
  source: "manual_edit" | "ai_revision", summary: string, acceptedFinding?: ReviewFindingRecord) {
  const db = getDb();
  const contract = contractById(contractId);
  ensureEditable(contract);

  const targets = new Map<string, ClauseChange>();
  const fields = new Map<string, string>();
  const headings = new Map<string, string>();
  for (const change of changes) {
    if ("clauseUid" in change) targets.set(change.clauseUid, change);
    else if (source !== "manual_edit") throw new HttpError(422, "仅支持手动修改文档字段");
    else if (change.field.startsWith("heading:")) headings.set(change.field.slice(8), change.body);
    else fields.set(change.field, change.body);
  }
  const targetIds = new Set([...targets.keys(), ...headings.keys()]);

  let base: ContractVersionRecord;
  let current: ContractVersionRecord;
  let latestVersionNumber: number;

  if (baseVersionId === contract.currentVersionId) {
    current = versionById(contractId, contract.currentVersionId);
    base = current;
    const maxRow = prepareCached(db, MAX_VERSION_NUMBER_SQL).get(contractId) as { max_num: number | null } | undefined;
    latestVersionNumber = Number(maxRow?.max_num ?? current.versionNumber);
  } else {
    const versions = versionsFor(contractId);
    const byId = new Map<string, ContractVersionRecord>();
    for (const item of versions) byId.set(item.id, item);
    const foundBase = byId.get(baseVersionId);
    if (!foundBase) throw new HttpError(404, "合同版本不存在");
    const foundCurrent = byId.get(contract.currentVersionId);
    if (!foundCurrent) throw new HttpError(404, "合同版本不存在");
    base = foundBase;
    current = foundCurrent;
    latestVersionNumber = versions[0].versionNumber;

    const baseClauseUids = new Set<string>();
    for (const clause of base.clauses) baseClauseUids.add(clause.clauseUid);
    for (const uid of targetIds) {
      if (!baseClauseUids.has(uid)) throw new HttpError(422, "目标条款不存在");
    }

    let cursor: ContractVersionRecord | undefined = current;
    const conflicts = new Set<string>();
    if (fields.size) conflicts.add("合同信息");
    while (cursor && cursor.id !== base.id) {
      const parent: ContractVersionRecord | undefined = cursor.parentVersionId ? byId.get(cursor.parentVersionId) : undefined;
      const childTargets = new Map<string, ContractClause>();
      for (const clause of cursor.clauses) {
        if (targetIds.has(clause.clauseUid)) childTargets.set(clause.clauseUid, clause);
      }
      const parentTargets = new Map<string, ContractClause>();
      if (parent) {
        for (const clause of parent.clauses) {
          if (targetIds.has(clause.clauseUid)) parentTargets.set(clause.clauseUid, clause);
        }
      }
      for (const uid of targetIds) {
        if (!clausesEqual(parentTargets.get(uid), childTargets.get(uid))) conflicts.add(uid);
      }
      cursor = parent;
    }
    if (!cursor || conflicts.size) throw new HttpError(409, "合同版本冲突", {
      conflictingClauseUids: cursor ? [...conflicts] : [...targets.keys()], baseVersion: base, currentVersion: current,
    });
  }

  if (base === current) {
    const baseClauseUids = new Set<string>();
    for (const clause of base.clauses) baseClauseUids.add(clause.clauseUid);
    for (const uid of targetIds) {
      if (!baseClauseUids.has(uid)) throw new HttpError(422, "目标条款不存在");
    }
  }

  const original = { title: contract.title, counterparty: contract.counterparty, meta: contract.meta };
  const header = structuredClone(original);
  for (const [field, value] of fields) {
    if (field === "title") {
      if (!value.trim()) throw new HttpError(422, "合同标题不能为空");
      header.title = value;
    } else if (field.startsWith("feeRows:")) {
      const [, index, column] = field.split(":");
      const row = header.meta.feeRows?.[Number(index)];
      if (!row || !["item", "spec", "amount"].includes(column)) throw new HttpError(422, "费用行不存在");
      row[column as keyof typeof row] = value;
    } else if (field.startsWith("attachment:")) {
      const index = Number(field.split(":")[1]);
      if (header.meta.attachments?.[index] === undefined) throw new HttpError(422, "附件不存在");
      header.meta.attachments[index] = value;
    } else {
      Object.assign(header.meta, { [field]: value });
      if (field === (contract.stance === "甲方" ? "partyB" : "partyA")) header.counterparty = value;
    }
  }
  const headerChanged = fields.size > 0 && encode(original) !== encode(header);
  const modified = new Set<string>();
  const bodyChanges = new Set<string>();
  const clauses = current.clauses.map(originalClause => {
    const title = headings.get(originalClause.clauseUid) ?? originalClause.title;
    const clause = title === originalClause.title ? originalClause : { ...originalClause, title };
    if (clause !== originalClause) {
      modified.add(clause.clauseUid);
      bodyChanges.add(clause.clauseUid);
    }
    const change = targets.get(clause.clauseUid);
    if (!change) return clause;
    const richHtml = source === "manual_edit" && change.richHtml !== undefined
      ? sanitizeRichHtml(change.richHtml) : undefined;
    if (richHtml && richBody(richHtml) !== change.body.replace(/\r\n?/g, "\n"))
      throw new HttpError(422, "富文本与审查正文不一致，请重新编辑该条款");
    if (change.body === clause.body && (richHtml === undefined || richHtml === (clause.richHtml ?? ""))) return clause;
    if (change.body !== clause.body) bodyChanges.add(clause.clauseUid);
    modified.add(clause.clauseUid);
    return { ...clause, body: change.body, richHtml: richHtml || undefined };
  });
  if (!modified.size && !headerChanged) return { contract, version: current, diffs: diffClauses(undefined, current.clauses) };

  const versionNumber = latestVersionNumber + 1;
  const version: ContractVersionRecord = {
    id: id(), contractId, parentVersionId: current.id, versionNumber, versionLabel: `v1.${versionNumber - 1}`,
    actor: source === "ai_revision" ? "EchoAI" : preferences().name, source, summary,
    header: headerChanged ? header : current.header,
    focusClauseUid: modified.values().next().value ?? null, clauses, createdAt: now(),
  };
  insertVersion(db, version);

  const clauseByUid = new Map<string, ContractClause>();
  for (const clause of clauses) clauseByUid.set(clause.clauseUid, clause);

  for (const finding of findingsFor(current.id)) {
    const touched = bodyChanges.has(finding.clauseUid);
    const appliedFinding = finding.id === acceptedFinding?.id ? acceptedFinding : undefined;
    if (touched && finding.riskLevel !== "high" && !appliedFinding) continue;
    const clause = clauseByUid.get(finding.clauseUid)!;
    const excerptRange = locateExcerpt(clause.body, finding.originalExcerpt);
    insertFinding(db, {
      ...(appliedFinding ?? finding), id: id(), versionId: version.id, excerptGrounded: !!excerptRange, excerptRange,
      ...(touched ? { suggestion: "", warnings: [] } : {}),
      ...(touched && !appliedFinding ? { status: "pending", ignoreReason: undefined, decidedBy: null, decidedAt: null } : {}),
    });
  }
  const updated = { ...contract, ...header,
    originalHeader: contract.originalHeader ?? (headerChanged ? original : undefined),
    currentVersionId: version.id,
    reviewedVersionId: !headerChanged && !bodyChanges.size && contract.reviewedVersionId === current.id
      ? version.id : contract.reviewedVersionId, currentVersionLabel: version.versionLabel,
    hasUnconfirmedEdits: true, updatedAt: version.createdAt };
  updateContract(updated);
  audit(contractId, source, { baseVersionId, versionId: version.id, changedClauseUids: [...modified], changedFields: [...fields.keys()], summary },
    { versionLabel: version.versionLabel, clauseUid: version.focusClauseUid }, source === "ai_revision" ? "ai" : "user");
  return { contract: updated, version, diffs: diffClauses(current.clauses, clauses) };
}
