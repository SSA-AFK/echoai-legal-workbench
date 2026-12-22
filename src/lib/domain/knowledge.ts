import { identity, type Role } from "@/lib/auth/context";
import { z } from "zod";
import { prepareCached } from "@/lib/db/cache";
import { getDb } from "@/lib/db/client";
import { canMaintainKnowledge, category, HttpError, nonempty, stance } from "@/lib/http";
import { indexDocument, indexQaEntry, removeQaIndex } from "@/lib/ai/indexing";
import { encode, rows } from "@/lib/db/store";
import { normalizeVisibleRoles, parseVisibleRoles, type KnowledgeVisibleRole } from "@/lib/knowledge/libraries";
import type { KbDocumentRecord, KbQaEntryRecord, PlaybookRuleRecord } from "@/lib/types";

const terms = z.array(nonempty.max(160)).max(60);
const librarySchema = z.object({ kbId: nonempty });
export const documentInput = librarySchema.extend({
  title: nonempty.max(300), content: nonempty.max(2_000_000), category: z.union([category, z.literal("general")]).default("general"),
  fileType: nonempty.default("txt"), status: z.enum(["parsed", "parsing", "unparsed"]).default("parsed"), isFavorite: z.boolean().default(false),
});
export const ruleInput = librarySchema.extend({
  category, stance, dimension: nonempty, riskLevel: z.enum(["high", "med", "ok"]),
  standardPosition: nonempty, fallbackPosition: nonempty, hardStop: nonempty, triggerKeywords: terms.min(1),
  signals: z.object({ any: terms.optional(), none: terms.optional(), number: z.object({
    unit: z.enum(["小时", "个月", "日", "%"]), operator: z.enum(["gt", "lt"]),
    threshold: z.number().finite().nonnegative(), missing: z.boolean().optional(),
  }).optional() }).nullable().optional(),
  recommendedClause: z.string(),
});

export const qaSubmitInput = z.object({
  kbId: nonempty.default("kb2"),
  category: z.union([category, z.literal("general")]).default("general"),
  question: nonempty.max(600),
  answer: nonempty.max(8000),
  sourceType: z.enum(["saved_turn", "hit_test", "manual"]).default("manual"),
  sourceId: z.string().nullable().optional(),
  status: z.enum(["pending", "approved"]).optional(),
});

export const qaPatchInput = z.object({
  kbId: nonempty.optional(),
  category: z.union([category, z.literal("general")]).optional(),
  question: nonempty.max(600).optional(),
  answer: nonempty.max(8000).optional(),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
});

const UPSERT_DOCUMENT_SQL = `INSERT INTO kb_documents VALUES (?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET kb_id = excluded.kb_id, data = excluded.data`;
const UPSERT_QA_SQL = `INSERT INTO kb_qa_entries VALUES (?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET kb_id = excluded.kb_id, status = excluded.status, data = excluded.data`;

export const libraryVisibilityInput = z.object({
  kbId: nonempty,
  visibleRoles: z.array(z.enum(["admin", "legal", "staff"])).min(1),
});

export function libraryName(id: string): string {
  const library = prepareCached(getDb(), "SELECT name FROM kb_libraries WHERE id = ?").get(id);
  if (!library) throw new HttpError(422, "知识库不存在");
  return String(library.name);
}

export function visibleLibraryIds(role?: Role): Set<string> | null {
  const effectiveRole = role ?? identity.getStore()?.role;
  if (!effectiveRole || effectiveRole === "admin" || effectiveRole === "legal" || effectiveRole === "demo") {
    return null;
  }
  const libraryRows = prepareCached(getDb(), "SELECT id, visible_roles FROM kb_libraries ORDER BY rowid").all() as Array<{
    id: string;
    visible_roles: string;
  }>;
  const allowed = new Set<string>();
  for (const row of libraryRows) {
    if (parseVisibleRoles(row.visible_roles, String(row.id)).includes("staff")) {
      allowed.add(String(row.id));
    }
  }
  return allowed;
}

export function assertLibraryVisible(kbId: string): string {
  const name = libraryName(kbId);
  const allowed = visibleLibraryIds();
  if (allowed && !allowed.has(kbId)) {
    throw new HttpError(403, "当前角色无权访问该知识库");
  }
  return name;
}

export function updateLibraryVisibility(kbId: string, visibleRoles: KnowledgeVisibleRole[]) {
  const name = libraryName(kbId);
  const normalized = normalizeVisibleRoles(visibleRoles);
  prepareCached(getDb(), "UPDATE kb_libraries SET visible_roles = ? WHERE id = ?").run(JSON.stringify(normalized), kbId);
  return { id: kbId, name, visibleRoles: normalized };
}

export function listKnowledge() {
  const allowed = visibleLibraryIds();
  const allDocuments = rows<KbDocumentRecord>("SELECT data FROM kb_documents ORDER BY rowid");
  const documents = allowed ? allDocuments.filter(doc => allowed.has(doc.kbId)) : allDocuments;
  const docsByKb = new Map<string, KbDocumentRecord[]>();
  for (const doc of documents) {
    const bucket = docsByKb.get(doc.kbId);
    if (bucket) bucket.push(doc);
    else docsByKb.set(doc.kbId, [doc]);
  }
  const libraryRows = prepareCached(getDb(), "SELECT id, name, visible_roles FROM kb_libraries ORDER BY rowid").all() as Array<{
    id: string;
    name: string;
    visible_roles: string;
  }>;
  const kbs = libraryRows
    .filter(library => !allowed || allowed.has(String(library.id)))
    .map(library => ({
      id: String(library.id),
      name: String(library.name),
      visibleRoles: parseVisibleRoles(library.visible_roles, String(library.id)),
      documents: docsByKb.get(String(library.id)) ?? [],
    }));
  return { kbs, documents };
}

export function documentById(id: string): KbDocumentRecord {
  const document = rows<KbDocumentRecord>("SELECT data FROM kb_documents WHERE id = ?", id)[0];
  if (!document) throw new HttpError(404, "知识库文档不存在");
  return document;
}

export function ruleById(id: string): PlaybookRuleRecord {
  const rule = rows<PlaybookRuleRecord>("SELECT data FROM playbook_rules WHERE id = ?", id)[0];
  if (!rule) throw new HttpError(404, "Playbook 规则不存在");
  return rule;
}

export function writeDocument(document: KbDocumentRecord): void {
  const db = getDb();
  prepareCached(db, UPSERT_DOCUMENT_SQL).run(document.id, document.kbId, encode(document));
  indexDocument(db, document);
}

export function listPlaybookRules(): PlaybookRuleRecord[] {
  const allowed = visibleLibraryIds();
  const all = rows<PlaybookRuleRecord>("SELECT data FROM playbook_rules ORDER BY rowid");
  return allowed ? all.filter(rule => allowed.has(rule.kbId)) : all;
}

export function listQaEntries(): KbQaEntryRecord[] {
  const role = identity.getStore()?.role;
  if (role && !canMaintainKnowledge(role)) {
    const allowed = visibleLibraryIds(role);
    const approved = rows<KbQaEntryRecord>("SELECT data FROM kb_qa_entries WHERE status='approved' ORDER BY rowid DESC");
    return allowed ? approved.filter(entry => allowed.has(entry.kbId)) : approved;
  }
  return rows<KbQaEntryRecord>("SELECT data FROM kb_qa_entries ORDER BY rowid DESC");
}

export function qaEntryById(id: string): KbQaEntryRecord {
  const entry = rows<KbQaEntryRecord>("SELECT data FROM kb_qa_entries WHERE id = ?", id)[0];
  if (!entry) throw new HttpError(404, "标准 QA 条目不存在");
  return entry;
}

export function writeQaEntry(entry: KbQaEntryRecord): void {
  const db = getDb();
  prepareCached(db, UPSERT_QA_SQL).run(entry.id, entry.kbId, entry.status, encode(entry));
  indexQaEntry(db, entry);
}

export function deleteQaEntry(id: string): void {
  const db = getDb();
  removeQaIndex(db, id);
  prepareCached(db, "DELETE FROM kb_qa_entries WHERE id = ?").run(id);
}
