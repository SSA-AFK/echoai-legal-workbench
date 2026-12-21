import { z } from "zod";
import { getDb } from "./db";
import { category, HttpError, nonempty, stance } from "./http";
import { indexDocument } from "./indexing";
import { encode, rows } from "./store";
import type { KbDocumentRecord, PlaybookRuleRecord } from "./types";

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

export function libraryName(id: string): string {
  const library = getDb().prepare("SELECT name FROM kb_libraries WHERE id = ?").get(id);
  if (!library) throw new HttpError(422, "知识库不存在");
  return String(library.name);
}

export function listKnowledge() {
  const documents = rows<KbDocumentRecord>("SELECT data FROM kb_documents ORDER BY rowid");
  const kbs = getDb().prepare("SELECT id, name FROM kb_libraries ORDER BY rowid").all().map(library => ({
    ...library, documents: documents.filter(document => document.kbId === library.id),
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
  db.prepare(`INSERT INTO kb_documents VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET kb_id = excluded.kb_id, data = excluded.data`)
    .run(document.id, document.kbId, encode(document));
  indexDocument(db, document);
}
