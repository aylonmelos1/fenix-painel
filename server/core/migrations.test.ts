import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { migrate, migrations } from './migrations.js';

type MasterRow = { type: string; name: string; tbl_name: string; sql: string };
type Baseline = {
  master: MasterRow[];
  autoindexes: Array<{ name: string; tbl_name: string }>;
  tables: Record<string, unknown[]>;
};

const baseline = JSON.parse(readFileSync(new URL('./fixtures/schema-baseline.json', import.meta.url), 'utf8')) as Baseline;

const normalize = (sql: string) => sql.replace(/\s+/g, ' ').replace(/\s*([(),])\s*/g, '$1').trim();

const expected: Baseline = { ...baseline, master: baseline.master.map((row) => ({ ...row, sql: normalize(row.sql) })) };

function snapshot(db: Database.Database): Baseline {
  const master = (db.prepare("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name").all() as MasterRow[])
    .map((row) => ({ ...row, sql: normalize(row.sql) }));
  const autoindexes = db.prepare("SELECT name, tbl_name FROM sqlite_master WHERE name LIKE 'sqlite_autoindex_%' ORDER BY name").all() as Baseline['autoindexes'];
  const tables: Baseline['tables'] = {};
  for (const row of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all() as Array<{ name: string }>) {
    tables[row.name] = db.prepare(`PRAGMA table_info("${row.name}")`).all();
  }
  return { master, autoindexes, tables };
}

function legacyDatabase() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  for (const type of ['table', 'index']) {
    for (const row of baseline.master.filter((entry) => entry.type === type)) db.exec(row.sql);
  }
  return db;
}

test('a fresh database matches the schema produced by the pre-migration code', () => {
  const db = new Database(':memory:');
  migrate(db, 1);
  assert.deepEqual(snapshot(db), expected);
  assert.equal(db.pragma('user_version', { simple: true }), 1);
});

test('migration 2 adds the certificate expiry tables on top of the baseline', () => {
  const db = new Database(':memory:');
  migrate(db, 1);
  const baselineTables = Object.keys(snapshot(db).tables);
  migrate(db);
  assert.equal(db.pragma('user_version', { simple: true }), 2);
  const added = Object.keys(snapshot(db).tables).filter((name) => !baselineTables.includes(name)).sort();
  assert.deepEqual(added, ['certificate_expiry_digest_items', 'certificate_expiry_digests']);
  const column = (db.prepare('PRAGMA table_info(fenix_connections)').all() as Array<{ name: string; notnull: number; dflt_value: string }>).find((c) => c.name === 'certificate_expiry_enabled');
  assert.deepEqual(column && { notnull: column.notnull, dflt_value: column.dflt_value }, { notnull: 1, dflt_value: '0' });
});

test('a legacy database at user_version 0 only gets its version set', () => {
  const db = legacyDatabase();
  db.prepare("INSERT INTO users (id, name, created_at) VALUES ('u1', 'Ana', '2026-01-01T00:00:00.000Z')").run();
  db.prepare("INSERT INTO settings (key, value_ciphertext, updated_at) VALUES ('k', 'v', '2026-01-01T00:00:00.000Z')").run();
  db.prepare("INSERT INTO notifications (user_id, title, message, dedupe_key, created_at) VALUES ('u1', 't', 'm', 'd', '2026-01-01T00:00:00.000Z')").run();
  const before = snapshot(db);
  assert.equal(db.pragma('user_version', { simple: true }), 0);
  migrate(db, 1);
  assert.equal(db.pragma('user_version', { simple: true }), 1);
  assert.deepEqual(snapshot(db), before);
  assert.deepEqual(snapshot(db), expected);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM settings').get() as { n: number }).n, 1);
  assert.equal((db.prepare('SELECT COUNT(*) AS n FROM notifications').get() as { n: number }).n, 1);
});

test('migrate is idempotent and refuses a database newer than the code', () => {
  const db = new Database(':memory:');
  migrate(db);
  migrate(db);
  assert.equal(db.pragma('user_version', { simple: true }), migrations.length);
  db.pragma(`user_version = ${migrations.length + 1}`);
  assert.throws(() => migrate(db), /só conhece até/);
});
