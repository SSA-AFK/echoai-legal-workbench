import type { DatabaseSync } from "node:sqlite";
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

export function tokenize(text: string): string[] {
  const words = text.normalize("NFKC").toLowerCase().match(/\p{Script=Han}+|[a-z0-9]+/gu) ?? [];
  return words.flatMap(word => {
    if (!/^\p{Script=Han}/u.test(word)) return [word];
    const chars = [...word];
    return chars.flatMap((char, index) => index + 1 < chars.length ? [char, char + chars[index + 1]] : [char]);
  });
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
  if ([...cleaned].length <= maxChars) return [cleaned];

  // Split by sentence-ending punctuation while keeping delimiters attached.
  const sentences = cleaned
    .split(/(?<=[。！？；\n])/u)
    .map(s => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let buffer = "";

  const pushOversized = (segment: string) => {
    const chars = [...segment];
    const step = Math.max(1, maxChars - overlap);
    for (let start = 0; start < chars.length; start += step) {
      chunks.push(chars.slice(start, start + maxChars).join("").trim());
      if (start + maxChars >= chars.length) break;
    }
  };

  for (const sentence of sentences) {
    const sentenceLen = [...sentence].length;
    if (sentenceLen > maxChars) {
      if (buffer) {
        chunks.push(buffer.trim());
        buffer = "";
      }
      pushOversized(sentence);
      continue;
    }

    const candidate = buffer ? `${buffer}\n${sentence}` : sentence;
    if ([...candidate].length <= maxChars) {
      buffer = candidate;
    } else {
      if (buffer) chunks.push(buffer.trim());
      const tail = [...buffer].slice(-overlap).join("").trim();
      buffer = tail && [...`${tail}\n${sentence}`].length <= maxChars ? `${tail}\n${sentence}` : sentence;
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

export function removeChunks(db: DatabaseSync, documentId: string): void {
  db.prepare("DELETE FROM kb_chunks_fts WHERE chunk_id IN (SELECT id FROM kb_chunks WHERE document_id = ?)").run(documentId);
  db.prepare("DELETE FROM kb_chunks WHERE document_id = ?").run(documentId);
}

export function indexDocument(db: DatabaseSync, document: KbDocumentRecord): void {
  removeChunks(db, document.id);
  if (document.status !== "parsed") return;
  const insertChunk = db.prepare("INSERT INTO kb_chunks VALUES (?, ?, ?)");
  const insertFts = db.prepare("INSERT INTO kb_chunks_fts VALUES (?, ?, ?)");
  const chunks = chunkLegalDocument(document.content);
  chunks.forEach((chunk, index) => {
    const chunkId = `${document.id}:${index}`;
    const titleForIndex = chunk.headingPath ? `${document.title} ${chunk.headingPath}` : document.title;
    insertChunk.run(chunkId, document.id, chunk.content);
    insertFts.run(chunkId, tokenize(titleForIndex).join(" "), tokenize(chunk.content).join(" "));
  });
}

export function reindexAllDocuments(db: DatabaseSync): number {
  const docs = db.prepare("SELECT data FROM kb_documents ORDER BY rowid").all() as Array<{ data: string }>;
  for (const row of docs) {
    indexDocument(db, JSON.parse(row.data) as KbDocumentRecord);
  }
  return docs.length;
}

export function removeQaIndex(db: DatabaseSync, qaId: string): void {
  db.prepare("DELETE FROM kb_qa_fts WHERE qa_id = ?").run(qaId);
}

export function indexQaEntry(db: DatabaseSync, entry: KbQaEntryRecord): void {
  removeQaIndex(db, entry.id);
  if (entry.status !== "approved") return;
  db.prepare("INSERT INTO kb_qa_fts VALUES (?, ?, ?)").run(
    entry.id,
    tokenize(entry.question).join(" "),
    tokenize(entry.answer).join(" ")
  );
}
