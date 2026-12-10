import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { dataDirPath } from './config.js';
import { migrate } from './migrations.js';
import { seedDemoUser } from './demo-seed.js';

const dataDir = dataDirPath();
mkdirSync(dataDir, { recursive: true, mode: 0o700 });

export const db = new Database(join(dataDir, 'fenix-painel.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
migrate(db);
seedDemoUser(db);
