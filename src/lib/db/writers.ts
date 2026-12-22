import type { DatabaseSync } from "node:sqlite";
import { prepareCached } from "@/lib/db/cache";
import type {
  AuditEventRecord,
  ContractRecord,
  ContractVersionRecord,
  ReviewFindingRecord,
} from "@/lib/types";

export const encode = JSON.stringify;

const INSERT_CONTRACT_SQL = "INSERT INTO contracts VALUES (?, ?, ?, ?)";
const INSERT_VERSION_SQL = "INSERT INTO contract_versions VALUES (?, ?, ?, ?, ?, ?)";
const INSERT_FINDING_SQL = "INSERT INTO review_findings VALUES (?, ?, ?, ?, ?, ?, ?)";
const INSERT_AUDIT_SQL = "INSERT INTO audit_events VALUES (?, ?, ?, ?, ?, ?, ?)";

export function insertContract(db: DatabaseSync, value: ContractRecord): void {
  prepareCached(db, INSERT_CONTRACT_SQL).run(
    value.id,
    value.currentVersionId,
    value.currentVersionId,
    encode(value)
  );
}

export function insertVersion(db: DatabaseSync, value: ContractVersionRecord): void {
  prepareCached(db, INSERT_VERSION_SQL).run(
    value.id,
    value.contractId,
    value.parentVersionId,
    value.versionNumber,
    encode(value.clauses),
    encode(value)
  );
}

export function insertFinding(db: DatabaseSync, value: ReviewFindingRecord): void {
  prepareCached(db, INSERT_FINDING_SQL).run(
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
  prepareCached(db, INSERT_AUDIT_SQL).run(
    value.id,
    value.contractId,
    value.kind,
    value.action,
    value.actor,
    value.versionLabel,
    encode(value)
  );
}
