import { identity } from "@/lib/auth/context";
import { accountSchema } from "@/lib/auth/schema";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { invalidateDbCache } from "@/lib/db/cache";
import { seedDb } from "@/lib/db/seed";
import { libraries } from "@/lib/knowledge/libraries";

// Older open workspaces can predate DOCX storage, including live in-memory sessions.
export function ensureDocumentStorage(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS contract_documents(
  version_id TEXT PRIMARY KEY REFERENCES contract_versions(id) ON DELETE CASCADE,
  docx BLOB NOT NULL
);`);
}

const schema = `
CREATE TABLE IF NOT EXISTS kb_libraries(
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  visible_roles TEXT NOT NULL DEFAULT '["admin","legal","staff"]'
);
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
CREATE INDEX IF NOT EXISTS findings_contract ON review_findings(contract_id);
CREATE TABLE IF NOT EXISTS audit_events(
  id TEXT PRIMARY KEY, contract_id TEXT REFERENCES contracts(id), kind TEXT NOT NULL,
  action TEXT NOT NULL, actor TEXT NOT NULL, version_label TEXT NOT NULL, data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_contract ON audit_events(contract_id);
CREATE INDEX IF NOT EXISTS audit_contract_action ON audit_events(contract_id, action);
CREATE TABLE IF NOT EXISTS kb_documents(
  id TEXT PRIMARY KEY, kb_id TEXT NOT NULL REFERENCES kb_libraries(id), data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS kb_documents_kb ON kb_documents(kb_id);
CREATE TABLE IF NOT EXISTS kb_chunks(
  id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES kb_documents(id) ON DELETE CASCADE, content TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS kb_chunks_doc ON kb_chunks(document_id);
CREATE VIRTUAL TABLE IF NOT EXISTS kb_chunks_fts USING fts5(chunk_id UNINDEXED, title, tokens, tokenize='unicode61');
CREATE TABLE IF NOT EXISTS kb_qa_entries(
  id TEXT PRIMARY KEY, kb_id TEXT NOT NULL REFERENCES kb_libraries(id),
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')), data TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS kb_qa_status ON kb_qa_entries(status);
CREATE VIRTUAL TABLE IF NOT EXISTS kb_qa_fts USING fts5(qa_id UNINDEXED, question_tokens, answer_tokens, tokenize='unicode61');
CREATE TABLE IF NOT EXISTS playbook_rules(id TEXT PRIMARY KEY, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY, contract_id TEXT REFERENCES contracts(id), data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS conversations_contract ON conversations(contract_id);
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id), data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversation_id);
CREATE TABLE IF NOT EXISTS saved_turns(id TEXT PRIMARY KEY, conversation_id TEXT REFERENCES conversations(id), data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS saved_turns_conversation ON saved_turns(conversation_id);
CREATE TABLE IF NOT EXISTS user_preferences(id INTEGER PRIMARY KEY CHECK(id = 1), data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cache_epochs(domain TEXT PRIMARY KEY, epoch INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO cache_epochs(domain, epoch) VALUES ('kb', 0), ('playbook', 0), ('preferences', 0), ('contracts', 0), ('versions_mut', 0), ('conversations', 0);
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_lib_ins AFTER INSERT ON kb_libraries BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_lib_upd AFTER UPDATE ON kb_libraries BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_lib_del AFTER DELETE ON kb_libraries BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_doc_ins AFTER INSERT ON kb_documents BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_doc_upd AFTER UPDATE ON kb_documents BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_doc_del AFTER DELETE ON kb_documents BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_chk_ins AFTER INSERT ON kb_chunks BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_chk_upd AFTER UPDATE ON kb_chunks BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_chk_del AFTER DELETE ON kb_chunks BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_qa_ins AFTER INSERT ON kb_qa_entries BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_qa_upd AFTER UPDATE ON kb_qa_entries BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_kb_qa_del AFTER DELETE ON kb_qa_entries BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'kb'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_pb_ins AFTER INSERT ON playbook_rules BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'playbook'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_pb_upd AFTER UPDATE ON playbook_rules BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'playbook'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_pb_del AFTER DELETE ON playbook_rules BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'playbook'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_pref_ins AFTER INSERT ON user_preferences BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'preferences'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_pref_upd AFTER UPDATE ON user_preferences BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'preferences'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_pref_del AFTER DELETE ON user_preferences BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'preferences'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_ctr_ins AFTER INSERT ON contracts BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_ctr_upd AFTER UPDATE ON contracts BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_ctr_del AFTER DELETE ON contracts BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
DROP TRIGGER IF EXISTS tr_epoch_ver_ins;
CREATE TRIGGER tr_epoch_ver_ins AFTER INSERT ON contract_versions BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain IN ('contracts', 'versions_mut'); END;
DROP TRIGGER IF EXISTS tr_epoch_ver_upd;
CREATE TRIGGER tr_epoch_ver_upd AFTER UPDATE ON contract_versions BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain IN ('contracts', 'versions_mut'); END;
DROP TRIGGER IF EXISTS tr_epoch_ver_del;
CREATE TRIGGER tr_epoch_ver_del AFTER DELETE ON contract_versions BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain IN ('contracts', 'versions_mut'); END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_fnd_ins AFTER INSERT ON review_findings BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_fnd_upd AFTER UPDATE ON review_findings BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_fnd_del AFTER DELETE ON review_findings BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_aud_ins AFTER INSERT ON audit_events BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_aud_upd AFTER UPDATE ON audit_events BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_aud_del AFTER DELETE ON audit_events BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'contracts'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_cnv_ins AFTER INSERT ON conversations BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_cnv_upd AFTER UPDATE ON conversations BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_cnv_del AFTER DELETE ON conversations BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_msg_ins AFTER INSERT ON messages BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_msg_upd AFTER UPDATE ON messages BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_msg_del AFTER DELETE ON messages BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_sav_ins AFTER INSERT ON saved_turns BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_sav_upd AFTER UPDATE ON saved_turns BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
CREATE TRIGGER IF NOT EXISTS tr_epoch_sav_del AFTER DELETE ON saved_turns BEGIN UPDATE cache_epochs SET epoch = epoch + 1 WHERE domain = 'conversations'; END;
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
    invalidateDbCache(db);
    throw error;
  }
}

export function getDb(): DatabaseSync {
  const active = identity.getStore();
  if (active) return active.db;
  if (state.echoaiLegalDb) return state.echoaiLegalDb;
  const path = process.env.ECHOAI_DB_PATH || "./data/echoai-legal.db";
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  return state.echoaiLegalDb = openWorkspace(path);
}

export function openWorkspace(path: string) {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -16000;");
    transaction(db, () => {
      db.exec(schema + accountSchema);
      ensureDocumentStorage(db);
      const kbCols = db.prepare("PRAGMA table_info(kb_libraries)").all() as Array<{ name: string }>;
      if (!kbCols.some(col => col.name === "visible_roles")) {
        db.exec(`ALTER TABLE kb_libraries ADD COLUMN visible_roles TEXT NOT NULL DEFAULT '["admin","legal","staff"]'`);
        for (const lib of libraries) {
          db.prepare("UPDATE kb_libraries SET visible_roles = ? WHERE id = ?").run(JSON.stringify(lib.visibleRoles), lib.id);
        }
      }
      const accessCols = db.prepare("PRAGMA table_info(access_rights)").all() as Array<{ name: string }>;
      if (!accessCols.some(col => col.name === "access_level")) {
        db.exec(`ALTER TABLE access_rights ADD COLUMN access_level TEXT NOT NULL DEFAULT 'editor'`);
        db.exec(`UPDATE access_rights SET access_level = CASE WHEN owner = 1 THEN 'owner' ELSE 'editor' END`);
      }
      if (!db.prepare("SELECT id FROM user_preferences WHERE id = 1").get()) seedDb(db);
    });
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
