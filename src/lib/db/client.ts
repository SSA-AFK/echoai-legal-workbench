import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { seedDb } from "@/lib/db/seed";

const schema = `
CREATE TABLE IF NOT EXISTS kb_libraries(id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contracts(
  id TEXT PRIMARY KEY, current_version_id TEXT NOT NULL REFERENCES contract_versions(id) DEFERRABLE INITIALLY DEFERRED,
  confirmed_version_id TEXT NOT NULL REFERENCES contract_versions(id) DEFERRABLE INITIALLY DEFERRED, data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contract_versions(
  id TEXT PRIMARY KEY, contract_id TEXT NOT NULL REFERENCES contracts(id),
  parent_version_id TEXT REFERENCES contract_versions(id), version_number INTEGER NOT NULL,
  clauses_json TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(contract_id, version_number)
);
CREATE TABLE IF NOT EXISTS review_findings(
  id TEXT PRIMARY KEY, contract_id TEXT NOT NULL REFERENCES contracts(id),
  version_id TEXT NOT NULL REFERENCES contract_versions(id), clause_uid TEXT NOT NULL,
  risk_level TEXT NOT NULL CHECK(risk_level IN ('high','med','ok')),
  status TEXT NOT NULL CHECK(status IN ('pending','accepted','ignored')), data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS findings_version ON review_findings(version_id);
CREATE TABLE IF NOT EXISTS audit_events(
  id TEXT PRIMARY KEY, contract_id TEXT REFERENCES contracts(id), kind TEXT NOT NULL,
  action TEXT NOT NULL, actor TEXT NOT NULL, version_label TEXT NOT NULL, data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_contract ON audit_events(contract_id);
CREATE TABLE IF NOT EXISTS kb_documents(
  id TEXT PRIMARY KEY, kb_id TEXT NOT NULL REFERENCES kb_libraries(id), data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kb_chunks(
  id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE, content TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS kb_chunks_fts USING fts5(chunk_id UNINDEXED, title, tokens, tokenize='unicode61');
CREATE TABLE IF NOT EXISTS kb_qa_entries(
  id TEXT PRIMARY KEY, kb_id TEXT NOT NULL REFERENCES kb_libraries(id),
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')), data TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS kb_qa_fts USING fts5(qa_id UNINDEXED, question_tokens, answer_tokens, tokenize='unicode61');
CREATE TABLE IF NOT EXISTS playbook_rules(id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY, contract_id TEXT REFERENCES contracts(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS saved_turns(id TEXT PRIMARY KEY, conversation_id TEXT REFERENCES conversations(id), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_preferences(id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);
`;

const state = globalThis as typeof globalThis & { echoaiLegalDb?: DatabaseSync };

export function transaction<T>(db: DatabaseSync, operation: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getDb(): DatabaseSync {
  if (state.echoaiLegalDb) return state.echoaiLegalDb;
  const path = process.env.ECHOAI_DB_PATH || "./data/echoai-legal.db";
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
    transaction(db, () => {
      db.exec(schema);
      if (!db.prepare("SELECT id FROM user_preferences WHERE id = 1").get()) seedDb(db);
    });
    state.echoaiLegalDb = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export function resetDbForTesting(): void {
  state.echoaiLegalDb?.close();
  delete state.echoaiLegalDb;
}
