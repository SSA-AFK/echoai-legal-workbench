import { getDb } from "@/lib/db/client";
import { extractHeadingPath, tokenize } from "@/lib/ai/indexing";
import { rows } from "@/lib/db/store";
import type {
  CitationItem,
  ContractCategory,
  HitTestChunkResult,
  HitTestResponse,
  HitTestRuleResult,
  PlaybookRuleRecord,
  Stance,
} from "@/lib/types";

export type Intent = "legal_qa" | "playbook_review" | "clause_revision";
export interface RouteContext {
  category: ContractCategory;
  stance: Stance;
}

export interface RankedRow {
  sourceType: "kb" | "qa";
  id: string;
  documentId: string;
  title: string;
  kbName: string;
  category: string;
  excerpt: string;
  headingPath: string;
  rawBm25: number;
  coarseRank: number;
  rerankScore: number;
}

const QUERY_STOP_PHRASES = [
  "请问", "如何", "怎么", "怎样", "什么", "哪些", "是否", "能否", "应该", "应当",
  "关于", "约定", "处理", "规定", "要求", "条款", "问题", "一下", "我们", "需要",
];

function extractCorePhrases(query: string): string[] {
  const normalized = normalizePolicyText(query)
    .replace(/[？?！!。，,、；;：:（）()《》【】\[\]“”"']/gu, " ")
    .trim();
  if (!normalized) return [];

  const segments = normalized.split(/\s+/u).filter(Boolean);
  const phrases = new Set<string>();
  for (const seg of segments) {
    if (seg.length >= 2) phrases.add(seg);
    let stripped = seg;
    for (const stop of QUERY_STOP_PHRASES) {
      stripped = stripped.replaceAll(stop, " ");
    }
    for (const part of stripped.split(/\s+/u)) {
      if (part.length >= 2) phrases.add(part);
    }
  }
  return [...phrases].sort((a, b) => b.length - a.length).slice(0, 8);
}

function coarseRecall(
  query: string,
  coarseLimit: number,
  category?: ContractCategory
): { terms: string[]; items: RankedRow[] } {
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
    const docs = docStmt.all(expr, category ?? null, category ?? null, coarseLimit).map(row => {
      const excerpt = String(row.content);
      return {
        sourceType: "kb" as const,
        id: String(row.id),
        documentId: String(row.document_id),
        title: String(row.title),
        kbName: String(row.kb_name ?? "企业知识库"),
        category: String(row.category ?? "general"),
        excerpt,
        headingPath: extractHeadingPath(excerpt),
        rawBm25: Number(row.raw_bm25 ?? 0),
        coarseRank: 0,
        rerankScore: 0,
      };
    });
    const qas = qaStmt.all(expr, category ?? null, category ?? null, coarseLimit).map(row => ({
      sourceType: "qa" as const,
      id: String(row.id),
      documentId: String(row.id),
      title: `标准 QA · ${String(row.title)}`,
      kbName: String(row.kb_name ?? "标准 QA 沉淀"),
      category: String(row.category ?? "general"),
      excerpt: String(row.content),
      headingPath: "",
      rawBm25: Number(row.raw_bm25 ?? 0),
      coarseRank: 0,
      rerankScore: 0,
    }));
    return [...docs, ...qas]
      .sort((a, b) => a.rawBm25 - b.rawBm25 || a.id.localeCompare(b.id))
      .slice(0, coarseLimit)
      .map((item, index) => ({ ...item, coarseRank: index + 1 }));
  };

  const activeTerms = specific.length ? specific : tokens;
  const ranked = specific.length ? lookup(specific) : [];
  const items = ranked.length ? ranked : lookup(tokens);
  return { terms: ranked.length ? activeTerms : tokens, items };
}

export function rerankCandidates(
  query: string,
  terms: string[],
  candidates: RankedRow[],
  category?: ContractCategory
): RankedRow[] {
  if (candidates.length === 0) return [];

  // Normalize BM25 within each source table separately so cross-table IDF scale differences don't skew ranking.
  const maxMagBySource = new Map<"kb" | "qa", number>([
    ["kb", 1],
    ["qa", 1],
  ]);
  for (const item of candidates) {
    const mag = Math.abs(item.rawBm25);
    const prev = maxMagBySource.get(item.sourceType) ?? 1;
    if (mag > prev) maxMagBySource.set(item.sourceType, mag);
  }

  const coreTerms = terms.filter(t => t.length >= 2);
  const evalTerms = coreTerms.length > 0 ? coreTerms : terms;
  const phrases = extractCorePhrases(query);
  const normalizedQuery = normalizePolicyText(query);

  const scored = candidates.map(item => {
    const cleanTitle = item.sourceType === "qa" ? item.title.replace(/^标准 QA · /u, "") : item.title;
    const normTitle = normalizePolicyText(cleanTitle);
    const normHeading = normalizePolicyText(item.headingPath);
    const normHeader = `${normTitle} ${normHeading}`.trim();
    const normBody = normalizePolicyText(item.excerpt);
    const normFull = `${normHeader} ${normBody}`;

    // 1. Source-normalized BM25 signal (0..1)
    const maxMag = maxMagBySource.get(item.sourceType) ?? 1;
    const bm25Norm = maxMag > 0 ? Math.min(1, Math.abs(item.rawBm25) / maxMag) : 0;

    // 2. Core token coverage in full text (0..1)
    let matchedCount = 0;
    let headerMatchedCount = 0;
    for (const term of evalTerms) {
      if (normFull.includes(term)) matchedCount++;
      if (normHeader.includes(term)) headerMatchedCount++;
    }
    const coverage = evalTerms.length > 0 ? matchedCount / evalTerms.length : 0;
    const headerCoverage = evalTerms.length > 0 ? headerMatchedCount / evalTerms.length : 0;

    // 3. Phrase / exact match signal (0..1)
    let phraseScore = 0;
    if (normalizedQuery.length >= 2 && normFull.includes(normalizedQuery)) {
      phraseScore = normHeader.includes(normalizedQuery) ? 1.0 : 0.85;
    } else if (phrases.length > 0) {
      let best = 0;
      for (const phrase of phrases) {
        if (normHeader.includes(phrase)) {
          best = Math.max(best, Math.min(0.95, 0.55 + phrase.length * 0.06));
        } else if (normBody.includes(phrase)) {
          best = Math.max(best, Math.min(0.8, 0.35 + phrase.length * 0.05));
        }
      }
      phraseScore = best;
    }

    // 4. Category & QA affinity bonus (0..1)
    let affinity = 0;
    if (category && item.category === category) affinity += 0.5;
    if (item.sourceType === "qa" && (headerCoverage >= 0.5 || phraseScore >= 0.6)) affinity += 0.5;

    // Weighted combination mapped into [15, 99]
    const rawCombined =
      bm25Norm * 0.24 +
      coverage * 0.30 +
      phraseScore * 0.24 +
      headerCoverage * 0.16 +
      Math.min(1, affinity) * 0.06;

    const rerankScore = Math.max(15, Math.min(99, Math.round(15 + rawCombined * 84)));
    return { ...item, rerankScore };
  });

  return scored.sort((a, b) =>
    b.rerankScore - a.rerankScore ||
    a.coarseRank - b.coarseRank ||
    a.id.localeCompare(b.id)
  );
}

function queryRankedChunks(
  query: string,
  limit: number,
  category?: ContractCategory,
  useRerank = true
): { terms: string[]; items: RankedRow[]; coarseCount: number; mode: "fts_only" | "fts_plus_rerank" } {
  const coarseLimit = useRerank ? Math.max(20, limit * 4) : limit;
  const { terms, items: coarseItems } = coarseRecall(query, coarseLimit, category);
  if (!useRerank) {
    const magnitudes = coarseItems.map(item => Math.abs(item.rawBm25));
    const maxMag = Math.max(...magnitudes, 1);
    const ftsOnlyItems = coarseItems.slice(0, limit).map((item, idx) => ({
      ...item,
      rerankScore: Math.max(15, Math.min(99, Math.round(45 + (magnitudes[idx] / maxMag) * 53))),
    }));
    return { terms, items: ftsOnlyItems, coarseCount: coarseItems.length, mode: "fts_only" };
  }

  const reranked = rerankCandidates(query, terms, coarseItems, category);
  return {
    terms,
    items: reranked.slice(0, limit),
    coarseCount: coarseItems.length,
    mode: "fts_plus_rerank",
  };
}

export function searchKnowledge(
  query: string,
  limit = 3,
  category?: ContractCategory,
  options?: { rerank?: boolean }
): CitationItem[] {
  const { items } = queryRankedChunks(query, limit, category, options?.rerank ?? true);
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
  options?: { limit?: number; category?: ContractCategory | "all"; stance?: Stance | "all"; rerank?: boolean }
): HitTestResponse {
  const started = performance.now();
  const limit = Math.min(Math.max(1, options?.limit ?? 8), 20);
  const category = options?.category && options.category !== "all" ? options.category : undefined;
  const stance = options?.stance && options.stance !== "all" ? options.stance : undefined;
  const useRerank = options?.rerank ?? true;

  const { terms, items, coarseCount, mode } = queryRankedChunks(query, limit, category, useRerank);

  const chunks: HitTestChunkResult[] = items.map(item => {
    const haystack = normalizePolicyText(`${item.title} ${item.headingPath} ${item.excerpt}`);
    const matchedTerms = terms.filter(t => t.length >= 2 && haystack.includes(t)).slice(0, 10);
    return {
      sourceType: item.sourceType,
      id: item.id,
      documentId: item.documentId,
      title: item.title,
      kbName: item.kbName,
      category: item.category,
      excerpt: item.excerpt,
      headingPath: item.headingPath || undefined,
      score: item.rerankScore,
      rawBm25: Number(item.rawBm25.toFixed(3)),
      coarseRank: item.coarseRank,
      rerankScore: item.rerankScore,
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
    retrievalMode: mode,
    coarseCandidateCount: coarseCount,
  };
}

const PURE_ADVISORY_QUESTION_RE =
  /(?:为什么|为何|什么是|什么叫|能否解释|解释一下|有什么区别|一般(?:怎么|如何|需要|应该|会)|通常(?:怎么|如何)|比较合理|比较好|比较合适|更合理|更合适|是否合理|是否需要|需要什么(?:程序|条件|手续)|怎么判断|如何判断)/u;

const QUESTION_PREFIX_RE = /^(?:请问)?(?:如何|怎样|怎么|是否)/u;

const QUOTED_REPLACEMENT_RE =
  /[「“"『][^「」“”"『』]+[」”"』]\s*(?:改为|改成|替换为|修改为|变更为|调整为)\s*[「“"『][^「」“”"『』]+[」”"』]/u;

const DIRECT_REVISION_TARGET_RE =
  /(?:(?:帮我|请帮我|麻烦).{0,16}(?:改写|修订|修改|替换|改为|改成|变更为|调整为|变更|采纳|调整.{0,12}条款|重写)|(?:把|将).{1,40}(?:改为|改成|替换为|修改为|变更为|调整为|改写|修订|修改|替换|重写))/u;

const REVISION_VERB_RE =
  /(?:改写|修订|修改|替换|改为|改成|变更为|调整为|变更|采纳|调整.{0,12}条款|重写)/u;

const PLAYBOOK_REVIEW_RE = /(?:审查|审阅|红线|风险排查|playbook)/iu;

const CONTRACT_ACTION_HINT_RE = /(?:帮我|请|这份合同|当前合同|本合同)/u;

function isClauseRevisionInstruction(trimmed: string): boolean {
  if (PURE_ADVISORY_QUESTION_RE.test(trimmed)) return false;
  if (QUOTED_REPLACEMENT_RE.test(trimmed) || DIRECT_REVISION_TARGET_RE.test(trimmed)) {
    return true;
  }
  if (QUESTION_PREFIX_RE.test(trimmed)) return false;
  return REVISION_VERB_RE.test(trimmed);
}

function isPlaybookReviewInstruction(trimmed: string): boolean {
  if (PURE_ADVISORY_QUESTION_RE.test(trimmed)) return false;
  if (!PLAYBOOK_REVIEW_RE.test(trimmed)) return false;
  if (QUESTION_PREFIX_RE.test(trimmed) && !CONTRACT_ACTION_HINT_RE.test(trimmed)) {
    return false;
  }
  return true;
}

function classifyIntent(text: string, context?: RouteContext): Intent {
  if (!context) return "legal_qa";
  const trimmed = text.trim();
  if (isClauseRevisionInstruction(trimmed)) return "clause_revision";
  if (isPlaybookReviewInstruction(trimmed)) return "playbook_review";
  return "legal_qa";
}

export function routeIntent(text: string, context?: RouteContext, forced?: Intent) {
  const intent: Intent = forced ?? classifyIntent(text, context);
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
