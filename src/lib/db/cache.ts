import type { DatabaseSync, StatementSync } from "node:sqlite";

const MAX_CACHED_STATEMENTS = 256;
const MAX_DOMAIN_CACHE_ENTRIES = 256;

export type CacheDomain =
  | "all"
  | "kb"
  | "playbook"
  | "preferences"
  | "contracts"
  | "versions_mut"
  | "conversations";

interface DomainBucket {
  epoch: string;
  values: Map<string, unknown>;
}

interface DbState {
  statements: Map<string, StatementSync>;
  lastGlobalVersion: string;
  dataVersion: number;
  ftsSignature: string;
  domainEpochs: Map<CacheDomain, number>;
  buckets: Map<CacheDomain, DomainBucket>;
}

const dbStates = new WeakMap<DatabaseSync, DbState>();

function getState(db: DatabaseSync): DbState {
  let state = dbStates.get(db);
  if (!state) {
    state = {
      statements: new Map(),
      lastGlobalVersion: "",
      dataVersion: -1,
      ftsSignature: "",
      domainEpochs: new Map(),
      buckets: new Map(),
    };
    dbStates.set(db, state);
  }
  return state;
}

export function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== "object") return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) deepFreeze(value[i]);
  } else {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

export function prepareCached(db: DatabaseSync, sql: string): StatementSync {
  const { statements } = getState(db);
  let stmt = statements.get(sql);
  if (!stmt) {
    stmt = db.prepare(sql);
    if (statements.size >= MAX_CACHED_STATEMENTS) {
      const oldest = statements.keys().next().value;
      if (oldest !== undefined) statements.delete(oldest);
    }
    statements.set(sql, stmt);
  }
  return stmt;
}

export function invalidateDbCache(db: DatabaseSync): void {
  const state = dbStates.get(db);
  if (!state) return;
  state.lastGlobalVersion = "";
  state.ftsSignature = "";
  state.buckets.clear();
}

const VERSION_SQL = "SELECT total_changes() AS tc, (SELECT data_version FROM pragma_data_version) AS dv";
const EPOCHS_SQL = "SELECT domain, epoch FROM cache_epochs";
const FTS_SIG_SQL = `
  SELECT
    coalesce((SELECT hex(block) FROM kb_chunks_fts_data WHERE id = 10), '') AS cf,
    coalesce((SELECT hex(block) FROM kb_qa_fts_data WHERE id = 10), '') AS qf
`;

function syncVersions(db: DatabaseSync): DbState {
  const state = getState(db);
  const row = prepareCached(db, VERSION_SQL).get() as { tc: number; dv: number };
  const globalVer = `${row.dv}:${row.tc}`;
  if (state.lastGlobalVersion !== globalVer) {
    state.lastGlobalVersion = globalVer;
    state.dataVersion = row.dv;
    const rows = prepareCached(db, EPOCHS_SQL).all() as Array<{ domain: string; epoch: number }>;
    for (const entry of rows) {
      state.domainEpochs.set(entry.domain as CacheDomain, Number(entry.epoch));
    }
    const fts = prepareCached(db, FTS_SIG_SQL).get() as { cf: string; qf: string };
    state.ftsSignature = `${fts.cf}:${fts.qf}`;
  }
  return state;
}

export function getDbVersion(db: DatabaseSync): string {
  return syncVersions(db).lastGlobalVersion;
}

export function cachedByDomain<T>(
  db: DatabaseSync,
  domain: CacheDomain,
  key: string,
  compute: () => T
): T {
  // Never read or publish uncommitted data while inside a SQLite transaction.
  if (db.isTransaction) return compute();

  const state = syncVersions(db);
  const epoch = domain === "all"
    ? `${state.lastGlobalVersion}:${state.ftsSignature}`
    : domain === "kb"
      ? `${state.dataVersion}:${state.domainEpochs.get("kb") ?? 0}:${state.ftsSignature}`
      : `${state.dataVersion}:${state.domainEpochs.get(domain) ?? 0}`;
  let bucket = state.buckets.get(domain);
  if (!bucket) {
    bucket = { epoch, values: new Map() };
    state.buckets.set(domain, bucket);
  } else if (bucket.epoch !== epoch) {
    bucket.epoch = epoch;
    bucket.values.clear();
  }
  if (bucket.values.has(key)) {
    const hit = bucket.values.get(key) as T;
    bucket.values.delete(key);
    bucket.values.set(key, hit);
    return hit;
  }
  const value = compute();
  lruSet(bucket.values, key, value, MAX_DOMAIN_CACHE_ENTRIES);
  return value;
}

export function cachedByDbVersion<T>(db: DatabaseSync, key: string, compute: () => T): T {
  return cachedByDomain(db, "all", key, compute);
}

export function lruGet<K, V>(map: Map<K, V>, key: K): V | undefined {
  if (!map.has(key)) return undefined;
  const value = map.get(key)!;
  map.delete(key);
  map.set(key, value);
  return value;
}

export function lruSet<K, V>(map: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (map.has(key)) map.delete(key);
  else if (map.size >= maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}
