import { identity } from "@/lib/auth/context";
import { randomUUID } from "node:crypto";
import type { SQLInputValue } from "node:sqlite";
import { cachedByDomain, prepareCached } from "@/lib/db/cache";
import { getDb } from "@/lib/db/client";
import { encode, insertAudit, insertContract, insertFinding, insertVersion } from "@/lib/db/writers";
import type { AuditEventRecord, UserPreferences } from "@/lib/types";

export { encode, insertAudit, insertContract, insertFinding, insertVersion };

export const now = () => new Date().toISOString();
export const id = randomUUID;

export function rows<T>(sql: string, ...params: SQLInputValue[]): T[] {
  return prepareCached(getDb(), sql)
    .all(...params)
    .map((row) => JSON.parse(String(row.data)) as T);
}

const PREFS_SQL = "SELECT data FROM user_preferences WHERE id = 1";

export function preferences(): UserPreferences {
  const db = getDb();
  const active = identity.getStore();
  if (active) return { ...active.profile };
  const cached = cachedByDomain<UserPreferences>(db, "preferences", "user_preferences", () => {
    const row = prepareCached(db, PREFS_SQL).get() as { data: string } | undefined;
    return JSON.parse(String(row?.data)) as UserPreferences;
  });
  return { ...cached };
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
    detail: action === "finding_ignored" && "ignoreReason" in payload && payload.ignoreReason
      ? "忽略风险 · " + payload.ignoreReason : action,
    payloadJson: encode({ ...payload, actorId: identity.getStore()?.uid }),
    createdAt: now(),
  });
}

export function savedTurns() {
  const user = identity.getStore();
  if (!user) throw new Error("需要登录");
  if (user.role === "demo") return rows("SELECT data FROM saved_turns ORDER BY rowid DESC");
  return rows("SELECT data FROM saved_turns WHERE id IN (SELECT item FROM private_saves WHERE uid=?) ORDER BY rowid DESC", user.uid);
}
