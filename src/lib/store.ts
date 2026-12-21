import { randomUUID } from "node:crypto";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import { getDb } from "./db";
import type { AuditEventRecord, ContractRecord, ContractVersionRecord, ReviewFindingRecord, UserPreferences } from "./types";

export const now = () => new Date().toISOString();
export const id = randomUUID;
export const encode = JSON.stringify;

export function rows<T>(sql: string, ...params: SQLInputValue[]): T[] {
  return getDb().prepare(sql).all(...params).map(row => JSON.parse(String(row.data)) as T);
}

export function preferences(): UserPreferences {
  return rows<UserPreferences>("SELECT data FROM user_preferences WHERE id = 1")[0];
}

export function insertContract(db: DatabaseSync, value: ContractRecord): void {
  db.prepare("INSERT INTO contracts VALUES (?, ?, ?, ?)").run(value.id, value.currentVersionId, value.currentVersionId, encode(value));
}

export function insertVersion(db: DatabaseSync, value: ContractVersionRecord): void {
  db.prepare("INSERT INTO contract_versions VALUES (?, ?, ?, ?, ?, ?)").run(
    value.id, value.contractId, value.parentVersionId, value.versionNumber, encode(value.clauses), encode(value)
  );
}

export function insertFinding(db: DatabaseSync, value: ReviewFindingRecord): void {
  db.prepare("INSERT INTO review_findings VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    value.id, value.contractId, value.versionId, value.clauseUid, value.riskLevel, value.status, encode(value)
  );
}

export function insertAudit(db: DatabaseSync, value: AuditEventRecord): void {
  db.prepare("INSERT INTO audit_events VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    value.id, value.contractId, value.kind, value.action, value.actor, value.versionLabel, encode(value)
  );
}

export function audit(
  contractId: string | null, action: string, payload: object,
  edit?: { versionLabel: string; clauseUid: string | null }, actorType: AuditEventRecord["actorType"] = "user",
): void {
  insertAudit(getDb(), {
    id: id(), contractId, action, actor: actorType === "ai" ? "EchoAI" : preferences().name, actorType,
    kind: edit ? "edit" : "audit", versionLabel: edit?.versionLabel ?? "", clauseUid: edit?.clauseUid ?? null,
    detail: action, payloadJson: encode(payload), createdAt: now(),
  });
}
