// Each enterprise has its own SQLite file. Resource grants and accounts never span files.
export const accountSchema = `
CREATE TABLE IF NOT EXISTS accounts(
  uid TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','legal','staff')), profile TEXT NOT NULL,
  disabled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions(
  digest TEXT PRIMARY KEY, uid TEXT NOT NULL REFERENCES accounts(uid), expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invitations(
  digest TEXT PRIMARY KEY, role TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS login_history(uid TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS access_rights(
  contract TEXT REFERENCES contracts(id) ON DELETE CASCADE, uid TEXT REFERENCES accounts(uid),
  owner INTEGER NOT NULL,
  access_level TEXT NOT NULL DEFAULT 'editor' CHECK(access_level IN ('owner','editor','viewer')),
  PRIMARY KEY(contract,uid)
);
CREATE TABLE IF NOT EXISTS private_chats(
  item TEXT PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE, uid TEXT REFERENCES accounts(uid)
);
CREATE TABLE IF NOT EXISTS private_saves(
  item TEXT PRIMARY KEY REFERENCES saved_turns(id) ON DELETE CASCADE, uid TEXT REFERENCES accounts(uid)
);
`;
