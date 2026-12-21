import type { DatabaseSync } from "node:sqlite";
import type { KbDocumentRecord, KbQaEntryRecord } from "./types";

export function tokenize(text: string): string[] {
  const words = text.normalize("NFKC").toLowerCase().match(/\p{Script=Han}+|[a-z0-9]+/gu) ?? [];
  return words.flatMap(word => {
    if (!/^\p{Script=Han}/u.test(word)) return [word];
    const chars = [...word];
    return chars.flatMap((char, index) => index + 1 < chars.length ? [char, char + chars[index + 1]] : [char]);
  });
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
  const sections = document.content.split(/\n\s*\n/u).filter(section => section.trim());
  let index = 0;
  for (const section of sections) {
    const characters = [...section.trim()];
    for (let start = 0; start < characters.length; start += 760) {
      const chunk = characters.slice(start, start + 800).join("");
      const chunkId = `${document.id}:${index++}`;
      insertChunk.run(chunkId, document.id, chunk);
      insertFts.run(chunkId, tokenize(document.title).join(" "), tokenize(chunk).join(" "));
      if (start + 800 >= characters.length) break;
    }
  }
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
