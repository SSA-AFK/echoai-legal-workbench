import type { DatabaseSync } from "node:sqlite";
import type {
  AuditEventRecord,
  ContractRecord,
  ContractVersionRecord,
  ReviewFindingRecord,
} from "@/lib/types";

export const encode = JSON.stringify;

export function insertContract(db: DatabaseSync, value: ContractRecord): void {
  db.prepare("INSERT INTO contracts VALUES (?, ?, ?, ?)").run(
    value.id,
    value.currentVersionId,
    value.currentVersionId,
    encode(value)
  );
}

export function insertVersion(db: DatabaseSync, value: ContractVersionRecord): void {
  db.prepare("INSERT INTO contract_versions VALUES (?, ?, ?, ?, ?, ?)").run(
    value.id,
    value.contractId,
    value.parentVersionId,
    value.versionNumber,
    encode(value.clauses),
    encode(value)
  );
}

export function insertFinding(db: DatabaseSync, value: ReviewFindingRecord): void {
  db.prepare("INSERT INTO review_findings VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    value.id,
    value.contractId,
    value.versionId,
    value.clauseUid,
    value.riskLevel,
    value.status,
    encode(value)
  );
}

export function insertAudit(db: DatabaseSync, value: AuditEventRecord): void {
  db.prepare("INSERT INTO audit_events VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    value.id,
    value.contractId,
    value.kind,
    value.action,
    value.actor,
    value.versionLabel,
    encode(value)
  );
}
