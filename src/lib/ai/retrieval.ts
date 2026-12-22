import { cachedByDomain, deepFreeze, lruGet, lruSet, prepareCached } from "@/lib/db/cache";
import { getDb } from "@/lib/db/client";
import { extractHeadingPath, tokenize } from "@/lib/ai/indexing";
import { visibleLibraryIds } from "@/lib/domain/knowledge";
import type {
  CitationItem,
  ContractCategory,
  HitTestChunkResult,
  HitTestResponse,
  HitTestRuleResult,
  KbQaEntryRecord,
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

interface InternalRankedRow extends RankedRow {
  _normHeader?: string;
  _normBody?: string;
}

interface DocMetaEntry {
  kbId: string;
  title: string;
  kbName: string;
  category: string;
  normTitle: string;
}

interface QaMetaEntry {
  id: string;
  kbId: string;
  title: string;
  content: string;
  kbName: string;
  category: string;
  normHeader: string;
  normBody: string;
}

interface ChunkCacheEntry {
  content: string;
  headingPath: string;
  normHeading: string;
  normBody: string;
}

interface QueryCacheEntry {
  terms: string[];
  items: RankedRow[];
  coarseCount: number;
  mode: "fts_only" | "fts_plus_rerank";
}

interface InMemoryBm25Index {
  ids: string[];
  docIds: string[];
  kbIds: string[];
  categories: string[];
  docLengths: Float32Array;
  avgDocLength: number;
  // Interleaved [slot, weightedTf, slot, weightedTf, ...] per term
  postings: Map<string, number[]>;
  scoresScratch: Float64Array;
  touchedScratch: Int32Array;
}

interface RetrievalIndex {
  docMeta: Map<string, DocMetaEntry>;
  chunkDocMap: Map<string, string>;
  qaMeta: Map<string, QaMetaEntry>;
  allowedDocsByCategory: Map<string, Set<string>>;
  chunkContentCache: Map<string, ChunkCacheEntry>;
  queryCache: Map<string, QueryCacheEntry>;
  docBm25: InMemoryBm25Index | null | undefined;
  qaBm25: InMemoryBm25Index | null | undefined;
}

interface IndexedPlaybookRule {
  rule: PlaybookRuleRecord;
  normalizedKeywords: string[];
}

interface PlaybookRulesIndex {
  all: IndexedPlaybookRule[];
  byScope: Map<string, IndexedPlaybookRule[]>;
}

const MAX_IN_MEMORY_CHUNKS = 50_000;
const MAX_CHUNK_CONTENT_CACHE = 4096;
const MAX_QUERY_CACHE = 256;

const DOC_META_SQL = `
  SELECT id,
    kb_id,
    json_extract(data, '$.title') AS title,
    json_extract(data, '$.kbName') AS kb_name,
    json_extract(data, '$.category') AS category
  FROM kb_documents
`;
const CHUNK_DOC_MAP_SQL = "SELECT id, document_id FROM kb_chunks";
const CHUNK_CONTENT_SQL = "SELECT content FROM kb_chunks WHERE id = ?";
const APPROVED_QA_SQL = "SELECT id, data FROM kb_qa_entries WHERE status = 'approved'";
const PLAYBOOK_ALL_SQL = "SELECT data FROM playbook_rules ORDER BY rowid";
const ALL_DOC_FTS_SQL = "SELECT chunk_id, title, tokens FROM kb_chunks_fts";
const ALL_QA_FTS_SQL = "SELECT qa_id, question_tokens, answer_tokens FROM kb_qa_fts";

const DOC_FTS_LIMIT_SQL = `
  SELECT chunk_id, bm25(kb_chunks_fts, 0.0, 4.0, 1.0) AS raw_bm25
  FROM kb_chunks_fts
  WHERE kb_chunks_fts MATCH ?
  ORDER BY raw_bm25, chunk_id LIMIT ?
`;
const DOC_FTS_SCAN_SQL = `
  SELECT chunk_id, bm25(kb_chunks_fts, 0.0, 4.0, 1.0) AS raw_bm25
  FROM kb_chunks_fts
  WHERE kb_chunks_fts MATCH ?
  ORDER BY raw_bm25, chunk_id
`;
const QA_FTS_SCAN_SQL = `
  SELECT qa_id, bm25(kb_qa_fts, 0.0, 4.5, 1.2) AS raw_bm25
  FROM kb_qa_fts
  WHERE kb_qa_fts MATCH ?
  ORDER BY raw_bm25, qa_id
`;

function accumulateFieldTokens(field: string, weight: number, tfMap: Map<string, number>): number {
  let count = 0;
  let start = 0;
  const len = field.length;
  while (start < len) {
    while (start < len && field.charCodeAt(start) === 32) start++;
    if (start >= len) break;
    let end = field.indexOf(" ", start);
    if (end < 0) end = len;
    const term = field.slice(start, end);
    tfMap.set(term, (tfMap.get(term) ?? 0) + weight);
    count++;
    start = end + 1;
  }
  return count;
}

function buildDocBm25Index(index: RetrievalIndex): InMemoryBm25Index | null {
  if (index.chunkDocMap.size > MAX_IN_MEMORY_CHUNKS) return null;
  const db = getDb();
  const rows = prepareCached(db, ALL_DOC_FTS_SQL).all() as Array<{
    chunk_id: string; title: string; tokens: string;
  }>;
  const ids: string[] = [];
  const docIds: string[] = [];
  const kbIds: string[] = [];
  const categories: string[] = [];
  const lengths: number[] = [];
  const postings = new Map<string, number[]>();
  const tfMap = new Map<string, number>();
  let totalLen = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const chunkId = String(row.chunk_id);
    const docId = index.chunkDocMap.get(chunkId);
    if (!docId) continue;
    const meta = index.docMeta.get(docId);
    if (!meta) continue;

    const slot = ids.length;
    ids.push(chunkId);
    docIds.push(docId);
    kbIds.push(meta.kbId);
    categories.push(meta.category);

    tfMap.clear();
    const docLen =
      accumulateFieldTokens(String(row.title ?? ""), 4.0, tfMap) +
      accumulateFieldTokens(String(row.tokens ?? ""), 1.0, tfMap);
    lengths.push(docLen);
    totalLen += docLen;

    for (const [term, weightedTf] of tfMap) {
      let list = postings.get(term);
      if (!list) {
        list = [];
        postings.set(term, list);
      }
      list.push(slot, weightedTf);
    }
  }

  const n = ids.length;
  return {
    ids,
    docIds,
    kbIds,
    categories,
    docLengths: Float32Array.from(lengths),
    avgDocLength: n > 0 ? totalLen / n : 1,
    postings,
    scoresScratch: new Float64Array(n),
    touchedScratch: new Int32Array(n),
  };
}

function buildQaBm25Index(index: RetrievalIndex): InMemoryBm25Index | null {
  if (index.qaMeta.size === 0) return null;
  const db = getDb();
  const rows = prepareCached(db, ALL_QA_FTS_SQL).all() as Array<{
    qa_id: string; question_tokens: string; answer_tokens: string;
  }>;
  const ids: string[] = [];
  const docIds: string[] = [];
  const kbIds: string[] = [];
  const categories: string[] = [];
  const lengths: number[] = [];
  const postings = new Map<string, number[]>();
  const tfMap = new Map<string, number>();
  let totalLen = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const qaId = String(row.qa_id);
    const meta = index.qaMeta.get(qaId);
    if (!meta) continue;

    const slot = ids.length;
    ids.push(qaId);
    docIds.push(qaId);
    kbIds.push(meta.kbId);
    categories.push(meta.category);

    tfMap.clear();
    const docLen =
      accumulateFieldTokens(String(row.question_tokens ?? ""), 4.5, tfMap) +
      accumulateFieldTokens(String(row.answer_tokens ?? ""), 1.2, tfMap);
    lengths.push(docLen);
    totalLen += docLen;

    for (const [term, weightedTf] of tfMap) {
      let list = postings.get(term);
      if (!list) {
        list = [];
        postings.set(term, list);
      }
      list.push(slot, weightedTf);
    }
  }

  const n = ids.length;
  return {
    ids,
    docIds,
    kbIds,
    categories,
    docLengths: Float32Array.from(lengths),
    avgDocLength: n > 0 ? totalLen / n : 1,
    postings,
    scoresScratch: new Float64Array(n),
    touchedScratch: new Int32Array(n),
  };
}

function scoreBm25(
  inv: InMemoryBm25Index,
  terms: string[],
  category: ContractCategory | undefined,
  allowedKbIds: Set<string> | null,
  limit: number
): Array<{ slot: number; score: number }> {
  const n = inv.ids.length;
  if (n === 0 || terms.length === 0) return [];
  const scores = inv.scoresScratch;
  const touched = inv.touchedScratch;
  const docLengths = inv.docLengths;
  const kbIds = inv.kbIds;
  const categories = inv.categories;
  const invAvgLen = 0.75 / Math.max(1e-6, inv.avgDocLength);
  let touchedCount = 0;

  try {
    for (let t = 0; t < terms.length; t++) {
      const list = inv.postings.get(terms[t]);
      if (!list) continue;
      const df = list.length >> 1;
      // Match SQLite FTS5 bm25() IDF exactly: max(1e-6, ln((N - df + 0.5) / (df + 0.5)))
      const idf = Math.max(1e-6, Math.log((n - df + 0.5) / (df + 0.5)));
      for (let p = 0; p < list.length; p += 2) {
        const slot = list[p];
        if (allowedKbIds && !allowedKbIds.has(kbIds[slot])) continue;
        if (category) {
          const cat = categories[slot];
          if (cat !== category && cat !== "general") continue;
        }
        const tf = list[p + 1];
        const denom = tf + 1.2 * (0.25 + docLengths[slot] * invAvgLen);
        const contrib = -idf * ((tf * 2.2) / denom);
        if (scores[slot] === 0) touched[touchedCount++] = slot;
        scores[slot] += contrib;
      }
    }

    if (touchedCount === 0) return [];

    // Keep only top `limit` best (lowest negative score) entries.
    const top: Array<{ slot: number; score: number }> = [];
    let worstIdx = -1;
    let worstScore = -Infinity;

    const isBetter = (slotA: number, scoreA: number, slotB: number, scoreB: number) =>
      scoreA < scoreB || (scoreA === scoreB && inv.ids[slotA].localeCompare(inv.ids[slotB]) < 0);

    for (let i = 0; i < touchedCount; i++) {
      const slot = touched[i];
      const score = scores[slot];
      if (top.length < limit) {
        top.push({ slot, score });
        if (top.length === limit) {
          worstIdx = 0;
          for (let k = 1; k < top.length; k++) {
            if (isBetter(top[worstIdx].slot, top[worstIdx].score, top[k].slot, top[k].score)) worstIdx = k;
          }
          worstScore = top[worstIdx].score;
        }
      } else if (score <= worstScore && isBetter(slot, score, top[worstIdx].slot, top[worstIdx].score)) {
        top[worstIdx] = { slot, score };
        worstIdx = 0;
        for (let k = 1; k < top.length; k++) {
          if (isBetter(top[worstIdx].slot, top[worstIdx].score, top[k].slot, top[k].score)) worstIdx = k;
        }
        worstScore = top[worstIdx].score;
      }
    }

    top.sort((a, b) => a.score - b.score || inv.ids[a.slot].localeCompare(inv.ids[b.slot]));
    return top;
  } finally {
    for (let i = 0; i < touchedCount; i++) scores[touched[i]] = 0;
  }
}

function getRetrievalIndex(): RetrievalIndex {
  const db = getDb();
  return cachedByDomain<RetrievalIndex>(db, "kb", "retrieval_index", () => {
    const docMeta = new Map<string, DocMetaEntry>();
    for (const row of prepareCached(db, DOC_META_SQL).all() as Array<{
      id: string; kb_id: string; title: string; kb_name: string | null; category: string | null;
    }>) {
      const title = String(row.title);
      docMeta.set(String(row.id), {
        kbId: String(row.kb_id),
        title,
        kbName: String(row.kb_name ?? "企业知识库"),
        category: String(row.category ?? "general"),
        normTitle: normalizePolicyText(title),
      });
    }

    const chunkDocMap = new Map<string, string>();
    for (const row of prepareCached(db, CHUNK_DOC_MAP_SQL).all() as Array<{ id: string; document_id: string }>) {
      chunkDocMap.set(String(row.id), String(row.document_id));
    }

    const qaMeta = new Map<string, QaMetaEntry>();
    for (const row of prepareCached(db, APPROVED_QA_SQL).all() as Array<{ id: string; data: string }>) {
      const parsed = JSON.parse(String(row.data)) as KbQaEntryRecord;
      const cleanTitle = parsed.question;
      qaMeta.set(String(row.id), {
        id: String(row.id),
        kbId: parsed.kbId,
        title: `标准 QA · ${cleanTitle}`,
        content: parsed.answer,
        kbName: parsed.kbName ?? "标准 QA 沉淀",
        category: parsed.category ?? "general",
        normHeader: normalizePolicyText(cleanTitle),
        normBody: normalizePolicyText(parsed.answer),
      });
    }

    return {
      docMeta,
      chunkDocMap,
      qaMeta,
      allowedDocsByCategory: new Map(),
      chunkContentCache: new Map(),
      queryCache: new Map(),
      docBm25: undefined,
      qaBm25: undefined,
    };
  });
}

function getAllowedDocs(index: RetrievalIndex, category: ContractCategory): Set<string> {
  let set = index.allowedDocsByCategory.get(category);
  if (!set) {
    set = new Set<string>();
    for (const [docId, meta] of index.docMeta) {
      if (meta.category === category || meta.category === "general") set.add(docId);
    }
    index.allowedDocsByCategory.set(category, set);
  }
  return set;
}

function getChunkEntry(index: RetrievalIndex, chunkId: string): ChunkCacheEntry | null {
  const cached = lruGet(index.chunkContentCache, chunkId);
  if (cached) return cached;
  const row = prepareCached(getDb(), CHUNK_CONTENT_SQL).get(chunkId) as { content: string } | undefined;
  if (!row) return null;
  const content = String(row.content);
  const headingPath = extractHeadingPath(content);
  const entry: ChunkCacheEntry = {
    content,
    headingPath,
    normHeading: headingPath ? normalizePolicyText(headingPath) : "",
    normBody: normalizePolicyText(content),
  };
  lruSet(index.chunkContentCache, chunkId, entry, MAX_CHUNK_CONTENT_CACHE);
  return entry;
}

function getPlaybookRulesIndex(): PlaybookRulesIndex {
  const db = getDb();
  return cachedByDomain<PlaybookRulesIndex>(db, "playbook", "playbook_rules_index", () => {
    const all: IndexedPlaybookRule[] = [];
    const byScope = new Map<string, IndexedPlaybookRule[]>();
    for (const row of prepareCached(db, PLAYBOOK_ALL_SQL).all() as Array<{ data: string }>) {
      const rule = deepFreeze(JSON.parse(String(row.data)) as PlaybookRuleRecord);
      const indexed: IndexedPlaybookRule = {
        rule,
        normalizedKeywords: rule.triggerKeywords.map(normalizePolicyText),
      };
      all.push(indexed);
      const scopeKey = `${rule.category}\0${rule.stance}`;
      const bucket = byScope.get(scopeKey);
      if (bucket) bucket.push(indexed);
      else byScope.set(scopeKey, [indexed]);
    }
    return { all, byScope };
  });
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

const SINGLE_HAN_RE = /^\p{Script=Han}$/u;

function coarseRecall(
  query: string,
  coarseLimit: number,
  category?: ContractCategory,
  allowedKbIds: Set<string> | null = null
): { terms: string[]; items: InternalRankedRow[] } {
  const tokens = [...new Set(tokenize(query.slice(0, 1800)))];
  const specific = tokens.filter(token => !SINGLE_HAN_RE.test(token));
  if (!tokens.length) return { terms: [], items: [] };

  const index = getRetrievalIndex();
  if (index.docBm25 === undefined) index.docBm25 = buildDocBm25Index(index);
  if (index.qaBm25 === undefined) index.qaBm25 = buildQaBm25Index(index);

  const match = (group: string[]) => group.map(token => `"${token}"`).join(" OR ");
  const db = getDb();

  const lookup = (terms: string[]): InternalRankedRow[] => {
    const docs: InternalRankedRow[] = [];

    if (index.docBm25) {
      const hits = scoreBm25(index.docBm25, terms, category, allowedKbIds, coarseLimit);
      for (let i = 0; i < hits.length; i++) {
        const { slot, score } = hits[i];
        const chunkId = index.docBm25.ids[slot];
        const docId = index.docBm25.docIds[slot];
        const meta = index.docMeta.get(docId);
        if (!meta) continue;
        const chunk = getChunkEntry(index, chunkId);
        if (!chunk) continue;
        docs.push({
          sourceType: "kb",
          id: chunkId,
          documentId: docId,
          title: meta.title,
          kbName: meta.kbName,
          category: meta.category,
          excerpt: chunk.content,
          headingPath: chunk.headingPath,
          rawBm25: score,
          coarseRank: 0,
          rerankScore: 0,
          _normHeader: chunk.normHeading ? `${meta.normTitle} ${chunk.normHeading}` : meta.normTitle,
          _normBody: chunk.normBody,
        });
      }
    } else {
      const expr = match(terms);
      const allowedDocs = category ? getAllowedDocs(index, category) : null;
      if (!allowedDocs && !allowedKbIds) {
        const rows = prepareCached(db, DOC_FTS_LIMIT_SQL).all(expr, coarseLimit) as Array<{ chunk_id: string; raw_bm25: number }>;
        for (const row of rows) {
          const chunkId = String(row.chunk_id);
          const docId = index.chunkDocMap.get(chunkId);
          if (!docId) continue;
          const meta = index.docMeta.get(docId);
          if (!meta) continue;
          const chunk = getChunkEntry(index, chunkId);
          if (!chunk) continue;
          docs.push({
            sourceType: "kb",
            id: chunkId,
            documentId: docId,
            title: meta.title,
            kbName: meta.kbName,
            category: meta.category,
            excerpt: chunk.content,
            headingPath: chunk.headingPath,
            rawBm25: Number(row.raw_bm25 ?? 0),
            coarseRank: 0,
            rerankScore: 0,
            _normHeader: chunk.normHeading ? `${meta.normTitle} ${chunk.normHeading}` : meta.normTitle,
            _normBody: chunk.normBody,
          });
        }
      } else if (!allowedDocs || allowedDocs.size > 0) {
        for (const rawRow of prepareCached(db, DOC_FTS_SCAN_SQL).iterate(expr) as IterableIterator<{ chunk_id: string; raw_bm25: number }>) {
          const chunkId = String(rawRow.chunk_id);
          const docId = index.chunkDocMap.get(chunkId);
          if (!docId || (allowedDocs && !allowedDocs.has(docId))) continue;
          const meta = index.docMeta.get(docId);
          if (!meta || (allowedKbIds && !allowedKbIds.has(meta.kbId))) continue;
          const chunk = getChunkEntry(index, chunkId);
          if (!chunk) continue;
          docs.push({
            sourceType: "kb",
            id: chunkId,
            documentId: docId,
            title: meta.title,
            kbName: meta.kbName,
            category: meta.category,
            excerpt: chunk.content,
            headingPath: chunk.headingPath,
            rawBm25: Number(rawRow.raw_bm25 ?? 0),
            coarseRank: 0,
            rerankScore: 0,
            _normHeader: chunk.normHeading ? `${meta.normTitle} ${chunk.normHeading}` : meta.normTitle,
            _normBody: chunk.normBody,
          });
          if (docs.length >= coarseLimit) break;
        }
      }
    }

    const qas: InternalRankedRow[] = [];
    if (index.qaBm25) {
      const hits = scoreBm25(index.qaBm25, terms, category, allowedKbIds, coarseLimit);
      for (let i = 0; i < hits.length; i++) {
        const { slot, score } = hits[i];
        const qa = index.qaMeta.get(index.qaBm25.ids[slot]);
        if (!qa) continue;
        qas.push({
          sourceType: "qa",
          id: qa.id,
          documentId: qa.id,
          title: qa.title,
          kbName: qa.kbName,
          category: qa.category,
          excerpt: qa.content,
          headingPath: "",
          rawBm25: score,
          coarseRank: 0,
          rerankScore: 0,
          _normHeader: qa.normHeader,
          _normBody: qa.normBody,
        });
      }
    } else if (index.qaMeta.size > 0) {
      const expr = match(terms);
      for (const rawRow of prepareCached(db, QA_FTS_SCAN_SQL).iterate(expr) as IterableIterator<{ qa_id: string; raw_bm25: number }>) {
        const qa = index.qaMeta.get(String(rawRow.qa_id));
        if (!qa) continue;
        if (allowedKbIds && !allowedKbIds.has(qa.kbId)) continue;
        if (category && qa.category !== category && qa.category !== "general") continue;
        qas.push({
          sourceType: "qa",
          id: qa.id,
          documentId: qa.id,
          title: qa.title,
          kbName: qa.kbName,
          category: qa.category,
          excerpt: qa.content,
          headingPath: "",
          rawBm25: Number(rawRow.raw_bm25 ?? 0),
          coarseRank: 0,
          rerankScore: 0,
          _normHeader: qa.normHeader,
          _normBody: qa.normBody,
        });
        if (qas.length >= coarseLimit) break;
      }
    }

    const merged = qas.length === 0 ? docs : docs.length === 0 ? qas : [...docs, ...qas];
    if (qas.length > 0 && docs.length > 0) {
      merged.sort((a, b) => a.rawBm25 - b.rawBm25 || a.id.localeCompare(b.id));
    }
    const sliced = merged.length > coarseLimit ? merged.slice(0, coarseLimit) : merged;
    for (let i = 0; i < sliced.length; i++) sliced[i].coarseRank = i + 1;
    return sliced;
  };

  const activeTerms = specific.length ? specific : tokens;
  const ranked = specific.length ? lookup(specific) : [];
  const items = ranked.length ? ranked : lookup(tokens);
  return { terms: ranked.length ? activeTerms : tokens, items };
}

function stripInternal(item: InternalRankedRow): RankedRow {
  return {
    sourceType: item.sourceType,
    id: item.id,
    documentId: item.documentId,
    title: item.title,
    kbName: item.kbName,
    category: item.category,
    excerpt: item.excerpt,
    headingPath: item.headingPath,
    rawBm25: item.rawBm25,
    coarseRank: item.coarseRank,
    rerankScore: item.rerankScore,
  };
}

export function rerankCandidates(
  query: string,
  terms: string[],
  candidates: RankedRow[],
  category?: ContractCategory
): RankedRow[] {
  if (candidates.length === 0) return [];

  // Normalize BM25 within each source table separately so cross-table IDF scale differences don't skew ranking.
  let maxKbMag = 1;
  let maxQaMag = 1;
  for (const item of candidates) {
    const mag = Math.abs(item.rawBm25);
    if (item.sourceType === "kb") {
      if (mag > maxKbMag) maxKbMag = mag;
    } else if (mag > maxQaMag) {
      maxQaMag = mag;
    }
  }

  const coreTerms = terms.filter(t => t.length >= 2);
  const evalTerms = coreTerms.length > 0 ? coreTerms : terms;
  const phrases = extractCorePhrases(query);
  const normalizedQuery = normalizePolicyText(query);

  const scored = (candidates as InternalRankedRow[]).map(item => {
    let normHeader = item._normHeader;
    let normBody = item._normBody;
    if (normHeader === undefined || normBody === undefined) {
      const cleanTitle = item.sourceType === "qa" ? item.title.replace(/^标准 QA · /u, "") : item.title;
      const normTitle = normalizePolicyText(cleanTitle);
      const normHeading = item.headingPath ? normalizePolicyText(item.headingPath) : "";
      normHeader = normHeading ? `${normTitle} ${normHeading}` : normTitle;
      normBody = normalizePolicyText(item.excerpt);
    }

    // 1. Source-normalized BM25 signal (0..1)
    const maxMag = item.sourceType === "kb" ? maxKbMag : maxQaMag;
    const bm25Norm = maxMag > 0 ? Math.min(1, Math.abs(item.rawBm25) / maxMag) : 0;

    // 2. Core token coverage in full text (0..1)
    let matchedCount = 0;
    let headerMatchedCount = 0;
    for (let i = 0; i < evalTerms.length; i++) {
      const term = evalTerms[i];
      const inHeader = normHeader.includes(term);
      if (inHeader) {
        headerMatchedCount++;
        matchedCount++;
      } else if (normBody.includes(term)) {
        matchedCount++;
      }
    }
    const coverage = evalTerms.length > 0 ? matchedCount / evalTerms.length : 0;
    const headerCoverage = evalTerms.length > 0 ? headerMatchedCount / evalTerms.length : 0;

    // 3. Phrase / exact match signal (0..1)
    let phraseScore = 0;
    if (normalizedQuery.length >= 2 && (normHeader.includes(normalizedQuery) || normBody.includes(normalizedQuery))) {
      phraseScore = normHeader.includes(normalizedQuery) ? 1.0 : 0.85;
    } else if (phrases.length > 0) {
      let best = 0;
      for (let i = 0; i < phrases.length; i++) {
        const phrase = phrases[i];
        if (normHeader.includes(phrase)) {
          const val = Math.min(0.95, 0.55 + phrase.length * 0.06);
          if (val > best) best = val;
        } else if (normBody.includes(phrase)) {
          const val = Math.min(0.8, 0.35 + phrase.length * 0.05);
          if (val > best) best = val;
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
    return { ...stripInternal(item), rerankScore };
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
): QueryCacheEntry {
  const allowedKbIds = visibleLibraryIds();
  if (allowedKbIds && allowedKbIds.size === 0) {
    return { terms: [], items: [], coarseCount: 0, mode: useRerank ? "fts_plus_rerank" : "fts_only" };
  }
  const index = getRetrievalIndex();
  const kbScope = allowedKbIds ? [...allowedKbIds].sort().join(",") : "*";
  const cacheKey = `${kbScope}\0${useRerank ? 1 : 0}\0${limit}\0${category ?? ""}\0${query}`;
  const cached = lruGet(index.queryCache, cacheKey);
  if (cached) return cached;

  const coarseLimit = useRerank ? Math.max(20, limit * 4) : limit;
  const { terms, items: coarseItems } = coarseRecall(query, coarseLimit, category, allowedKbIds);
  let result: QueryCacheEntry;
  if (!useRerank) {
    let maxMag = 1;
    for (const item of coarseItems) {
      const mag = Math.abs(item.rawBm25);
      if (mag > maxMag) maxMag = mag;
    }
    const ftsOnlyItems = coarseItems.slice(0, limit).map(item => ({
      ...stripInternal(item),
      rerankScore: Math.max(15, Math.min(99, Math.round(45 + (Math.abs(item.rawBm25) / maxMag) * 53))),
    }));
    result = { terms, items: ftsOnlyItems, coarseCount: coarseItems.length, mode: "fts_only" };
  } else {
    const reranked = rerankCandidates(query, terms, coarseItems, category);
    result = {
      terms,
      items: reranked.slice(0, limit),
      coarseCount: coarseItems.length,
      mode: "fts_plus_rerank",
    };
  }
  lruSet(index.queryCache, cacheKey, result, MAX_QUERY_CACHE);
  return result;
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
  const rulesIndex = getPlaybookRulesIndex();
  const candidates = category && stance
    ? (rulesIndex.byScope.get(`${category}\0${stance}`) ?? [])
    : rulesIndex.all;

  const allowedKbIds = visibleLibraryIds();
  const rules: HitTestRuleResult[] = [];
  for (const { rule, normalizedKeywords } of candidates) {
    if (allowedKbIds && !allowedKbIds.has(rule.kbId)) continue;
    if (category && rule.category !== category) continue;
    if (stance && rule.stance !== stance) continue;
    const matchedKeywords: string[] = [];
    for (let i = 0; i < normalizedKeywords.length; i++) {
      if (normalizedQuery.includes(normalizedKeywords[i])) {
        matchedKeywords.push(rule.triggerKeywords[i]);
      }
    }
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

export function classifyIntent(text: string, context?: RouteContext): Intent {
  if (!context) return "legal_qa";
  const trimmed = text.trim();
  if (isClauseRevisionInstruction(trimmed)) return "clause_revision";
  if (isPlaybookReviewInstruction(trimmed)) return "playbook_review";
  return "legal_qa";
}

export function matchPlaybookRules(
  text: string,
  context?: RouteContext,
  intent: Intent = "legal_qa"
): PlaybookRuleRecord[] {
  if (!context) return [];
  const scoped = getPlaybookRulesIndex().byScope.get(`${context.category}\0${context.stance}`) ?? [];
  if (intent !== "legal_qa") return scoped.map(item => item.rule);
  const allowedKbIds = visibleLibraryIds();
  const normalizedQuery = normalizePolicyText(text);
  const matched: PlaybookRuleRecord[] = [];
  for (const { rule, normalizedKeywords } of scoped) {
    if (allowedKbIds && !allowedKbIds.has(rule.kbId)) continue;
    for (let i = 0; i < normalizedKeywords.length; i++) {
      if (normalizedQuery.includes(normalizedKeywords[i])) {
        matched.push(rule);
        break;
      }
    }
  }
  return matched;
}

export function routeIntent(text: string, context?: RouteContext, forced?: Intent) {
  const intent: Intent = forced ?? classifyIntent(text, context);
  return {
    intent,
    knowledge: searchKnowledge(text, 3, context?.category),
    rules: matchPlaybookRules(text, context, intent),
  };
}

export const normalizePolicyText = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");
