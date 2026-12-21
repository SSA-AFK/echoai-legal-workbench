import { getDb } from "./db";
import { tokenize } from "./indexing";
import { rows } from "./store";
import type { CitationItem, ContractCategory, PlaybookRuleRecord, Stance } from "./types";

export type Intent = "legal_qa" | "playbook_review" | "clause_revision";
export interface RouteContext {
  category: ContractCategory;
  stance: Stance;
}

export function searchKnowledge(query: string, limit = 3, category?: ContractCategory): CitationItem[] {
  const tokens = [...new Set(tokenize(query.slice(0, 1800)))];
  const specific = tokens.filter(token => !/^\p{Script=Han}$/u.test(token));
  if (!tokens.length) return [];
  const match = (group: string[]) => group.map(token => `"${token}"`).join(" OR ");
  const statement = getDb().prepare(`
    SELECT c.id, c.content, json_extract(d.data, '$.title') AS title
    FROM kb_chunks_fts JOIN kb_chunks c ON chunk_id = c.id
    JOIN kb_documents d ON d.id = c.document_id
    WHERE kb_chunks_fts MATCH ?
      AND (? IS NULL OR json_extract(d.data, '$.category') IN (?, 'general'))
    ORDER BY bm25(kb_chunks_fts, 0.0, 4.0, 1.0), c.id LIMIT ?
  `);
  const lookup = (terms: string[]) => statement.all(match(terms), category ?? null, category ?? null, limit);
  const ranked = specific.length ? lookup(specific) : [];
  const results = ranked.length ? ranked : lookup(tokens);
  return results.map(row => ({
    sourceType: "kb", id: String(row.id), title: String(row.title), excerpt: String(row.content), grounded: true,
  }));
}

export function routeIntent(text: string, context?: RouteContext, forced?: Intent) {
  const intent: Intent = forced ?? (!context ? "legal_qa"
    : /^(?:请问)?(?:如何|怎样|怎么|为什么|什么是|是否|能否解释)/u.test(text.trim()) ? "legal_qa"
    : /(?:改写|修订|修改|替换|改为|改成|变更|采纳|调整.*条款|重写)/u.test(text) ? "clause_revision"
    : /(?:审查|审阅|红线|风险排查|playbook)/iu.test(text) ? "playbook_review" : "legal_qa");
  const rules = context ? rows<PlaybookRuleRecord>(`
    SELECT data FROM playbook_rules WHERE json_extract(data, '$.category') = ?
    AND json_extract(data, '$.stance') = ? ORDER BY rowid
  `, context.category, context.stance) : [];
  const normalizedQuery = normalizePolicyText(text);
  return {
    intent, knowledge: searchKnowledge(text, 3, context?.category),
    rules: intent === "legal_qa" ? rules.filter(rule => rule.triggerKeywords.some(keyword => normalizedQuery.includes(normalizePolicyText(keyword)))) : rules,
  };
}

export const normalizePolicyText = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
