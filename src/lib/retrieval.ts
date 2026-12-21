import { getDb } from "./db";
import { tokenize } from "./indexing";
import { rows } from "./store";
import type {
  CitationItem,
  ContractCategory,
  HitTestChunkResult,
  HitTestResponse,
  HitTestRuleResult,
  PlaybookRuleRecord,
  Stance,
} from "./types";

export type Intent = "legal_qa" | "playbook_review" | "clause_revision";
export interface RouteContext {
  category: ContractCategory;
  stance: Stance;
}

interface RankedRow {
  sourceType: "kb" | "qa";
  id: string;
  documentId: string;
  title: string;
  kbName: string;
  category: string;
  excerpt: string;
  rawBm25: number;
}

function queryRankedChunks(query: string, limit: number, category?: ContractCategory): { terms: string[]; items: RankedRow[] } {
  const tokens = [...new Set(tokenize(query.slice(0, 1800)))];
  const specific = tokens.filter(token => !/^\p{Script=Han}$/u.test(token));
  if (!tokens.length) return { terms: [], items: [] };

  const match = (group: string[]) => group.map(token => `"${token}"`).join(" OR ");
  const db = getDb();

  const docStmt = db.prepare(`
    SELECT c.id, c.document_id, c.content,
      json_extract(d.data, '$.title') AS title,
      json_extract(d.data, '$.kbName') AS kb_name,
      json_extract(d.data, '$.category') AS category,
      bm25(kb_chunks_fts, 0.0, 4.0, 1.0) AS raw_bm25
    FROM kb_chunks_fts JOIN kb_chunks c ON chunk_id = c.id
    JOIN kb_documents d ON d.id = c.document_id
    WHERE kb_chunks_fts MATCH ?
      AND (? IS NULL OR json_extract(d.data, '$.category') IN (?, 'general'))
    ORDER BY raw_bm25, c.id LIMIT ?
  `);

  const qaStmt = db.prepare(`
    SELECT q.id,
      json_extract(q.data, '$.question') AS title,
      json_extract(q.data, '$.answer') AS content,
      json_extract(q.data, '$.kbName') AS kb_name,
      json_extract(q.data, '$.category') AS category,
      bm25(kb_qa_fts, 0.0, 4.5, 1.2) AS raw_bm25
    FROM kb_qa_fts JOIN kb_qa_entries q ON qa_id = q.id
    WHERE q.status = 'approved'
      AND kb_qa_fts MATCH ?
      AND (? IS NULL OR json_extract(q.data, '$.category') IN (?, 'general'))
    ORDER BY raw_bm25, q.id LIMIT ?
  `);

  const lookup = (terms: string[]): RankedRow[] => {
    const expr = match(terms);
    const docs = docStmt.all(expr, category ?? null, category ?? null, limit).map(row => ({
      sourceType: "kb" as const,
      id: String(row.id),
      documentId: String(row.document_id),
      title: String(row.title),
      kbName: String(row.kb_name ?? "企业知识库"),
      category: String(row.category ?? "general"),
      excerpt: String(row.content),
      rawBm25: Number(row.raw_bm25 ?? 0),
    }));
    const qas = qaStmt.all(expr, category ?? null, category ?? null, limit).map(row => ({
      sourceType: "qa" as const,
      id: String(row.id),
      documentId: String(row.id),
      title: `标准 QA · ${String(row.title)}`,
      kbName: String(row.kb_name ?? "标准 QA 沉淀"),
      category: String(row.category ?? "general"),
      excerpt: String(row.content),
      rawBm25: Number(row.raw_bm25 ?? 0),
    }));
    return [...docs, ...qas].sort((a, b) => a.rawBm25 - b.rawBm25 || a.id.localeCompare(b.id)).slice(0, limit);
  };

  const activeTerms = specific.length ? specific : tokens;
  const ranked = specific.length ? lookup(specific) : [];
  const items = ranked.length ? ranked : lookup(tokens);
  return { terms: ranked.length ? activeTerms : tokens, items };
}

export function searchKnowledge(query: string, limit = 3, category?: ContractCategory): CitationItem[] {
  const { items } = queryRankedChunks(query, limit, category);
  return items.map(item => ({
    sourceType: item.sourceType,
    id: item.id,
    title: item.title,
    excerpt: item.excerpt,
    grounded: true,
  }));
}

export function hitTestKnowledge(
  query: string,
  options?: { limit?: number; category?: ContractCategory | "all"; stance?: Stance | "all" }
): HitTestResponse {
  const started = performance.now();
  const limit = Math.min(Math.max(1, options?.limit ?? 8), 20);
  const category = options?.category && options.category !== "all" ? options.category : undefined;
  const stance = options?.stance && options.stance !== "all" ? options.stance : undefined;

  const { terms, items } = queryRankedChunks(query, limit, category);
  const magnitudes = items.map(item => Math.abs(item.rawBm25));
  const maxMag = Math.max(...magnitudes, 1);

  const chunks: HitTestChunkResult[] = items.map((item, idx) => {
    const haystack = normalizePolicyText(`${item.title} ${item.excerpt}`);
    const matchedTerms = terms.filter(t => t.length >= 2 && haystack.includes(t)).slice(0, 10);
    // SQLite BM25 is negative (more negative = stronger match). Convert to intuitive 0-100 score.
    const ratio = magnitudes[idx] / maxMag;
    const score = Math.max(15, Math.min(99, Math.round(45 + ratio * 53)));
    return {
      sourceType: item.sourceType,
      id: item.id,
      documentId: item.documentId,
      title: item.title,
      kbName: item.kbName,
      category: item.category,
      excerpt: item.excerpt,
      score,
      rawBm25: Number(item.rawBm25.toFixed(3)),
      matchedTerms,
    };
  });

  const normalizedQuery = normalizePolicyText(query);
  const allRules = rows<PlaybookRuleRecord>("SELECT data FROM playbook_rules ORDER BY rowid");
  const rules: HitTestRuleResult[] = [];
  for (const rule of allRules) {
    if (category && rule.category !== category) continue;
    if (stance && rule.stance !== stance) continue;
    const matchedKeywords = rule.triggerKeywords.filter(kw => normalizedQuery.includes(normalizePolicyText(kw)));
    if (matchedKeywords.length > 0) {
      rules.push({
        id: rule.id,
        dimension: rule.dimension,
        category: rule.category,
        stance: rule.stance,
        riskLevel: rule.riskLevel,
        kbName: rule.kbName,
        hardStop: rule.hardStop,
        matchedKeywords,
      });
    }
  }

  return {
    query,
    tokens: terms.slice(0, 24),
    chunks,
    rules,
    durationMs: Math.max(1, Math.round(performance.now() - started)),
  };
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
