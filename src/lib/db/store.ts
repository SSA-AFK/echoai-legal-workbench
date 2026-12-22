import { randomUUID } from "node:crypto";
import type { SQLInputValue } from "node:sqlite";
import { getDb } from "@/lib/db/client";
import { encode, insertAudit, insertContract, insertFinding, insertVersion } from "@/lib/db/writers";
import type { AuditEventRecord, UserPreferences } from "@/lib/types";

export { encode, insertAudit, insertContract, insertFinding, insertVersion };

export const now = () => new Date().toISOString();
export const id = randomUUID;

export function rows<T>(sql: string, ...params: SQLInputValue[]): T[] {
  return getDb()
    .prepare(sql)
    .all(...params)
    .map((row) => JSON.parse(String(row.data)) as T);
}

export function preferences(): UserPreferences {
  return rows<UserPreferences>("SELECT data FROM user_preferences WHERE id = 1")[0];
}

export function audit(
  contractId: string | null,
  action: string,
  payload: object,
  edit?: { versionLabel: string; clauseUid: string | null },
  actorType: AuditEventRecord["actorType"] = "user"
): void {
  insertAudit(getDb(), {
    id: id(),
    contractId,
    action,
    actor: actorType === "ai" ? "EchoAI" : preferences().name,
    actorType,
    kind: edit ? "edit" : "audit",
    versionLabel: edit?.versionLabel ?? "",
    clauseUid: edit?.clauseUid ?? null,
    detail: action,
    payloadJson: encode(payload),
    createdAt: now(),
  });
}
