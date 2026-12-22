import type { DatabaseSync } from "node:sqlite";
import { prepareCached } from "@/lib/db/cache";
import type { KbDocumentRecord, KbQaEntryRecord } from "@/lib/types";

export interface DocumentChunk {
  headingPath: string;
  body: string;
  content: string;
}

const DEFAULT_MAX_CHUNK_CHARS = 420;
const DEFAULT_OVERLAP_CHARS = 60;

const mdHeadingRe = /^(#{1,6})\s+(.+?)\s*#*$/u;
const chapterRe = /^第\s*[一二三四五六七八九十百零〇\d]+\s*[编章](?:\s*[、.：:]?\s*.*)?$/u;
const sectionRe = /^第\s*[一二三四五六七八九十百零〇\d]+\s*节(?:\s*[、.：:]?\s*.*)?$/u;
const articleRe = /^(?:#{1,6}\s+)?(第\s*[一二三四五六七八九十百零〇\d]+\s*条)(?:\s*[、.：:]?\s*(.*))?$/u;
const cnListHeadingRe = /^([一二三四五六七八九十]+、\s*[^。；！？]{1,36})$/u;
const numHeadingRe = /^(\d{1,3}(?:\.\d{1,3})?[、．.]\s*[^。；！？]{1,36})$/u;

const TOKEN_WORD_RE = /\p{Script=Han}+|[a-z0-9]+/gu;

function hasSurrogate(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdfff) return true;
  }
  return false;
}

function codePointLen(text: string): number {
  let surrogates = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) surrogates++;
  }
  return text.length - surrogates;
}

export function tokenize(text: string): string[] {
  const normalized = text.normalize("NFKC").toLowerCase();
  const out: string[] = [];
  TOKEN_WORD_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_WORD_RE.exec(normalized)) !== null) {
    const word = match[0];
    const c0 = word.charCodeAt(0);
    if ((c0 >= 97 && c0 <= 122) || (c0 >= 48 && c0 <= 57)) {
      out.push(word);
      continue;
    }
    if (!hasSurrogate(word)) {
      const len = word.length;
      for (let i = 0; i < len; i++) {
        out.push(word[i]);
        if (i + 1 < len) out.push(word.slice(i, i + 2));
      }
    } else {
      const chars = [...word];
      for (let i = 0; i < chars.length; i++) {
        out.push(chars[i]);
        if (i + 1 < chars.length) out.push(chars[i] + chars[i + 1]);
      }
    }
  }
  return out;
}

function detectHeading(line: string, hasArticles: boolean): { level: number; heading: string; inlineBody: string } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const art = articleRe.exec(trimmed);
  if (art) {
    const label = art[1].replace(/\s+/gu, "");
    const rest = (art[2] ?? "").trim();
    if (!rest) return { level: 3, heading: label, inlineBody: "" };
    const titledBody = /^([^：:。；！？]{1,36})[：:]\s*(\S.*)$/u.exec(rest);
    if (titledBody) {
      return { level: 3, heading: `${label} ${titledBody[1].trim()}`, inlineBody: titledBody[2].trim() };
    }
    if (/[。；！？]/u.test(rest)) {
      return { level: 3, heading: label, inlineBody: rest };
    }
    return { level: 3, heading: `${label} ${rest}`, inlineBody: "" };
  }

  const md = mdHeadingRe.exec(trimmed);
  if (md) {
    return { level: md[1].length, heading: md[2].trim(), inlineBody: "" };
  }

  if (chapterRe.test(trimmed) && trimmed.length <= 48 && !/[。！？]/u.test(trimmed)) {
    return { level: 1, heading: trimmed, inlineBody: "" };
  }

  if (sectionRe.test(trimmed) && trimmed.length <= 48 && !/[。！？]/u.test(trimmed)) {
    return { level: 2, heading: trimmed, inlineBody: "" };
  }

  if (cnListHeadingRe.test(trimmed)) {
    return { level: 2, heading: trimmed, inlineBody: "" };
  }

  if (!hasArticles && numHeadingRe.test(trimmed)) {
    return { level: 3, heading: trimmed, inlineBody: "" };
  }

  return null;
}

function splitLongText(text: string, maxChars = DEFAULT_MAX_CHUNK_CHARS, overlap = DEFAULT_OVERLAP_CHARS): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (codePointLen(cleaned) <= maxChars) return [cleaned];

  // Split by sentence-ending punctuation while keeping delimiters attached.
  const sentences = cleaned
    .split(/(?<=[。！？；\n])/u)
    .map(s => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = "";
  let bufferLen = 0;

  const pushOversized = (segment: string) => {
    const chars = [...segment];
    const step = Math.max(1, maxChars - overlap);
    for (let start = 0; start < chars.length; start += step) {
      chunks.push(chars.slice(start, start + maxChars).join("").trim());
      if (start + maxChars >= chars.length) break;
    }
  };

  for (const sentence of sentences) {
    const sentenceLen = codePointLen(sentence);
    if (sentenceLen > maxChars) {
      if (buffer) {
        chunks.push(buffer.trim());
        buffer = "";
        bufferLen = 0;
      }
      pushOversized(sentence);
      continue;
    }

    const nextLen = buffer ? bufferLen + 1 + sentenceLen : sentenceLen;
    if (nextLen <= maxChars) {
      buffer = buffer ? `${buffer}\n${sentence}` : sentence;
      bufferLen = nextLen;
    } else {
      if (buffer) chunks.push(buffer.trim());
      const tail = (hasSurrogate(buffer) ? [...buffer].slice(-overlap).join("") : buffer.slice(-overlap)).trim();
      const tailLen = tail ? codePointLen(tail) : 0;
      if (tail && tailLen + 1 + sentenceLen <= maxChars) {
        buffer = `${tail}\n${sentence}`;
        bufferLen = tailLen + 1 + sentenceLen;
      } else {
        buffer = sentence;
        bufferLen = sentenceLen;
      }
    }
  }

  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks.filter(Boolean);
}

export function chunkLegalDocument(
  content: string,
  options?: { maxChars?: number; overlap?: number }
): DocumentChunk[] {
  const maxChars = options?.maxChars ?? DEFAULT_MAX_CHUNK_CHARS;
  const overlap = options?.overlap ?? DEFAULT_OVERLAP_CHARS;
  const normalized = content.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n").trim();
  if (!normalized) return [];

  const lines = normalized.split("\n");
  const hasArticles = lines.some(line => articleRe.test(line.trim()));

  const headingStack: Array<{ level: number; title: string }> = [];
  const blocks: Array<{ headingPath: string; lines: string[] }> = [];
  let currentPath = "";
  let currentLines: string[] = [];

  const flushBlock = () => {
    const body = currentLines.join("\n").trim();
    if (body) {
      blocks.push({ headingPath: currentPath, lines: [body] });
    }
    currentLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      // Blank line separates paragraphs when there is no active heading structure.
      if (!currentPath && currentLines.length > 0) {
        flushBlock();
      } else if (currentLines.length > 0 && currentLines[currentLines.length - 1] !== "") {
        currentLines.push("");
      }
      continue;
    }

    const heading = detectHeading(trimmed, hasArticles);
    if (heading) {
      flushBlock();
      while (headingStack.length > 0 && headingStack[headingStack.length - 1].level >= heading.level) {
        headingStack.pop();
      }
      headingStack.push({ level: heading.level, title: heading.heading });
      currentPath = headingStack.map(item => item.title).join(" > ");
      if (heading.inlineBody) {
        currentLines.push(heading.inlineBody);
      }
      continue;
    }

    currentLines.push(trimmed);
  }
  flushBlock();

  // Handle documents that only contain headings without body lines.
  if (blocks.length === 0 && headingStack.length > 0) {
    const headingPath = headingStack.map(item => item.title).join(" > ");
    blocks.push({ headingPath, lines: [headingPath] });
  }

  const results: DocumentChunk[] = [];
  for (const block of blocks) {
    const rawBody = block.lines.join("\n").trim();
    const pieces = splitLongText(rawBody, maxChars, overlap);
    for (const piece of pieces) {
      const formatted = block.headingPath ? `【${block.headingPath}】\n${piece}` : piece;
      results.push({
        headingPath: block.headingPath,
        body: piece,
        content: formatted,
      });
    }
  }
  return results;
}

export function extractHeadingPath(chunkContent: string): string {
  const match = /^【([^】]+)】\n/u.exec(chunkContent);
  return match ? match[1] : "";
}

const DELETE_CHUNKS_FTS_SQL = "DELETE FROM kb_chunks_fts WHERE chunk_id IN (SELECT id FROM kb_chunks WHERE document_id = ?)";
const DELETE_CHUNKS_SQL = "DELETE FROM kb_chunks WHERE document_id = ?";
const INSERT_CHUNK_SQL = "INSERT INTO kb_chunks VALUES (?, ?, ?)";
const INSERT_CHUNK_FTS_SQL = "INSERT INTO kb_chunks_fts VALUES (?, ?, ?)";
const DELETE_QA_FTS_SQL = "DELETE FROM kb_qa_fts WHERE qa_id = ?";
const INSERT_QA_FTS_SQL = "INSERT INTO kb_qa_fts VALUES (?, ?, ?)";

export function removeChunks(db: DatabaseSync, documentId: string): void {
  prepareCached(db, DELETE_CHUNKS_FTS_SQL).run(documentId);
  prepareCached(db, DELETE_CHUNKS_SQL).run(documentId);
}

export function indexDocument(db: DatabaseSync, document: KbDocumentRecord): void {
  removeChunks(db, document.id);
  if (document.status !== "parsed") return;
  const insertChunk = prepareCached(db, INSERT_CHUNK_SQL);
  const insertFts = prepareCached(db, INSERT_CHUNK_FTS_SQL);
  const chunks = chunkLegalDocument(document.content);
  const docTitleTokens = tokenize(document.title).join(" ");
  for (let index = 0; index < chunks.length; index++) {
    const chunk = chunks[index];
    const chunkId = `${document.id}:${index}`;
    const titleTokens = chunk.headingPath ? `${docTitleTokens} ${tokenize(chunk.headingPath).join(" ")}` : docTitleTokens;
    insertChunk.run(chunkId, document.id, chunk.content);
    insertFts.run(chunkId, titleTokens, tokenize(chunk.content).join(" "));
  }
}

export function reindexAllDocuments(db: DatabaseSync): number {
  const docs = prepareCached(db, "SELECT data FROM kb_documents ORDER BY rowid").all() as Array<{ data: string }>;
  for (const row of docs) {
    indexDocument(db, JSON.parse(row.data) as KbDocumentRecord);
  }
  return docs.length;
}

export function removeQaIndex(db: DatabaseSync, qaId: string): void {
  prepareCached(db, DELETE_QA_FTS_SQL).run(qaId);
}

export function indexQaEntry(db: DatabaseSync, entry: KbQaEntryRecord): void {
  removeQaIndex(db, entry.id);
  if (entry.status !== "approved") return;
  prepareCached(db, INSERT_QA_FTS_SQL).run(
    entry.id,
    tokenize(entry.question).join(" "),
    tokenize(entry.answer).join(" ")
  );
}
