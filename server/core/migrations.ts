import type Database from 'better-sqlite3';

export type Migration = (db: Database.Database) => void;

const baselineSchema = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  fenix_user_id TEXT,
  name TEXT NOT NULL,
  email TEXT,
  session_ciphertext TEXT,
  demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  last_sync TEXT,
  last_fenix_auth_error TEXT,
  fenix_session_expired INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS buildings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_connection_id TEXT,
  remote_id TEXT,
  reference TEXT NOT NULL,
  municipality TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  area REAL,
  floors INTEGER,
  height TEXT,
  payload TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS building_documents (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  target_process_id TEXT,
  name TEXT NOT NULL,
  category_key TEXT NOT NULL,
  mimetype TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK(size_bytes > 0),
  sha256 TEXT NOT NULL,
  content_ciphertext BLOB NOT NULL,
  send_status TEXT NOT NULL DEFAULT 'awaiting_contract',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS building_documents_owner_building ON building_documents(owner_user_id, building_id, created_at DESC);
CREATE TABLE IF NOT EXISTS building_document_upload_operations (
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  request_fingerprint TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(owner_user_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS odoo_project_links (
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  odoo_project_id INTEGER NOT NULL CHECK(odoo_project_id > 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(owner_user_id, building_id)
);
CREATE TABLE IF NOT EXISTS processes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_connection_id TEXT,
  remote_id TEXT,
  building_id TEXT NOT NULL,
  protocol TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'Projeto técnico',
  status TEXT NOT NULL DEFAULT 'Em análise',
  stage TEXT NOT NULL DEFAULT '',
  notified_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS fenix_account_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_connection_id TEXT,
  process_id TEXT NOT NULL DEFAULT '',
  remote_id TEXT NOT NULL,
  remote_building_id TEXT NOT NULL DEFAULT '',
  building_id TEXT,
  building_reference TEXT NOT NULL DEFAULT '',
  municipality TEXT NOT NULL DEFAULT '',
  protocol TEXT NOT NULL DEFAULT '',
  request_number TEXT NOT NULL DEFAULT '',
  protocol_number TEXT NOT NULL DEFAULT '',
  service_type TEXT NOT NULL DEFAULT 'Solicitação',
  status TEXT NOT NULL DEFAULT '',
  renewal TEXT NOT NULL DEFAULT '',
  event TEXT NOT NULL DEFAULT '',
  protocol_date TEXT NOT NULL DEFAULT '',
  notification_number TEXT NOT NULL DEFAULT '',
  acp_protocol TEXT NOT NULL DEFAULT '',
  avcb_number TEXT NOT NULL DEFAULT '',
  dae_number TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS fenix_account_requests_user_updated ON fenix_account_requests(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS fenix_account_requests_source ON fenix_account_requests(source_connection_id, remote_id);
CREATE TABLE IF NOT EXISTS fenix_action_attempts (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id TEXT NOT NULL,
  process_id TEXT NOT NULL,
  action TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('submitting', 'verification_pending', 'confirmed', 'rejected')),
  baseline_request_ids_json TEXT NOT NULL DEFAULT '[]',
  project_id INTEGER,
  request_type_id INTEGER,
  result_json TEXT NOT NULL DEFAULT '{}',
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS fenix_action_attempts_owner_updated ON fenix_action_attempts(owner_user_id, updated_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS fenix_action_attempts_active_fingerprint ON fenix_action_attempts(owner_user_id, fingerprint) WHERE status IN ('submitting', 'verification_pending');
CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  status TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS process_histories (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  process_id TEXT NOT NULL,
  timeline_json TEXT NOT NULL DEFAULT '[]',
  latest_activity_at TEXT,
  analysis_entered_at TEXT,
  notification_entered_at TEXT,
  notification_count INTEGER NOT NULL DEFAULT 0,
  project_kind TEXT,
  history_available INTEGER NOT NULL DEFAULT 0,
  refresh_status TEXT NOT NULL DEFAULT 'pending',
  refreshed_at TEXT,
  error TEXT,
  PRIMARY KEY (user_id, process_id)
);
CREATE TABLE IF NOT EXISTS history_refresh_state (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'idle',
  started_at TEXT,
  completed_at TEXT,
  total_count INTEGER NOT NULL DEFAULT 0,
  processed_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS renewal_dispositions (
  process_id TEXT PRIMARY KEY,
  disposition TEXT NOT NULL CHECK(disposition IN ('archived', 'lost')),
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS fenix_request_slots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requested_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS fenix_request_slots_requested_at ON fenix_request_slots(requested_at);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_ciphertext TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id TEXT,
  process_id TEXT,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  dedupe_key TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS notifications_user_created ON notifications(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint_hash TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_ciphertext TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS push_subscriptions_owner ON push_subscriptions(owner_user_id);
CREATE TABLE IF NOT EXISTS push_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
  endpoint_hash TEXT NOT NULL REFERENCES push_subscriptions(endpoint_hash) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  delivered_at TEXT,
  last_error TEXT NOT NULL DEFAULT '',
  UNIQUE(notification_id, endpoint_hash)
);
CREATE INDEX IF NOT EXISTS push_deliveries_due ON push_deliveries(status, next_attempt_at);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  event TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  message TEXT NOT NULL DEFAULT '',
  building_name TEXT NOT NULL DEFAULT '',
  process_id TEXT NOT NULL DEFAULT '',
  protocol TEXT NOT NULL DEFAULT '',
  documents_json TEXT NOT NULL DEFAULT '[]',
  payload_ciphertext TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sending',
  attempts INTEGER NOT NULL DEFAULT 0,
  last_http_status INTEGER,
  last_error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  last_attempt_at TEXT,
  delivered_at TEXT,
  source_connection_id TEXT
);
CREATE INDEX IF NOT EXISTS webhook_deliveries_user_created ON webhook_deliveries(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS webhook_delivery_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  delivery_id INTEGER NOT NULL REFERENCES webhook_deliveries(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  http_status INTEGER,
  error TEXT NOT NULL DEFAULT '',
  attempted_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS webhook_delivery_attempts_delivery ON webhook_delivery_attempts(delivery_id, attempted_at DESC);
CREATE TABLE IF NOT EXISTS ai_chat_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  building_id TEXT,
  title TEXT NOT NULL DEFAULT 'Nova conversa',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_chat_sessions_user_updated ON ai_chat_sessions(user_id, updated_at DESC);
CREATE TABLE IF NOT EXISTS ai_chat_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES ai_chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  content TEXT NOT NULL,
  reasoning_summary TEXT NOT NULL DEFAULT '',
  sources_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_chat_messages_session_created ON ai_chat_messages(session_id, created_at);
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  sync_interval_minutes INTEGER NOT NULL DEFAULT 30,
  ai_data_access INTEGER NOT NULL DEFAULT 1,
  ai_include_documents INTEGER NOT NULL DEFAULT 1,
  ai_max_processes INTEGER NOT NULL DEFAULT 1000,
  ai_custom_prompt TEXT NOT NULL DEFAULT '',
  ai_response_prompt TEXT NOT NULL DEFAULT 'Explique os processos de incêndio em português simples, priorize pendências e próximos passos práticos e seja conciso.'
);
CREATE TABLE IF NOT EXISTS fenix_connections (
  id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data_user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  fenix_user_id TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  paused INTEGER NOT NULL DEFAULT 0,
  webhook_enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(owner_user_id, fenix_user_id)
);
CREATE INDEX IF NOT EXISTS fenix_connections_owner ON fenix_connections(owner_user_id, created_at);
CREATE TABLE IF NOT EXISTS fenix_connection_buildings (
  connection_id TEXT NOT NULL REFERENCES fenix_connections(id) ON DELETE CASCADE,
  remote_building_id TEXT NOT NULL,
  reference TEXT NOT NULL DEFAULT 'Edificação',
  municipality TEXT NOT NULL DEFAULT '',
  selected INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(connection_id, remote_building_id)
);
CREATE INDEX IF NOT EXISTS fenix_connection_buildings_selected ON fenix_connection_buildings(connection_id, selected);
CREATE INDEX IF NOT EXISTS sessions_expires_at ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS buildings_source ON buildings(source_connection_id, remote_id);
CREATE INDEX IF NOT EXISTS processes_source ON processes(source_connection_id, remote_id);
CREATE INDEX IF NOT EXISTS webhook_deliveries_source ON webhook_deliveries(source_connection_id);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_unique_event ON notifications(user_id,dedupe_key,title,message,created_at);
`;

const certificateExpirySchema = `
ALTER TABLE fenix_connections ADD COLUMN certificate_expiry_enabled INTEGER NOT NULL DEFAULT 0;
CREATE TABLE certificate_expiry_digests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_key TEXT NOT NULL,
  local_date TEXT NOT NULL,
  time_zone TEXT NOT NULL,
  delivery_id INTEGER REFERENCES webhook_deliveries(id) ON DELETE SET NULL,
  automatic_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(owner_user_id, account_key, local_date)
);
CREATE INDEX certificate_expiry_digests_delivery ON certificate_expiry_digests(delivery_id);
CREATE TABLE certificate_expiry_digest_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  digest_id INTEGER NOT NULL REFERENCES certificate_expiry_digests(id) ON DELETE CASCADE,
  owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_key TEXT NOT NULL,
  building_id TEXT NOT NULL,
  process_id TEXT NOT NULL,
  certificate_type TEXT NOT NULL CHECK(certificate_type IN ('AVCB', 'CLCB')),
  valid_until TEXT NOT NULL,
  threshold_days INTEGER NOT NULL CHECK(threshold_days > 0),
  UNIQUE(owner_user_id, account_key, building_id, process_id, certificate_type, valid_until, threshold_days)
);
`;

export const migrations: Migration[] = [
  (db) => {
    db.exec(baselineSchema);
  },
  (db) => {
    db.exec(certificateExpirySchema);
  }
];

export function migrate(db: Database.Database, target = migrations.length) {
  const current = db.pragma('user_version', { simple: true }) as number;
  if (current > migrations.length) {
    throw new Error(`Banco na versão ${current}, mas este código só conhece até a ${migrations.length}.`);
  }
  for (const [version, run] of migrations.entries()) {
    if (version < current || version >= target) continue;
    db.transaction(() => {
      run(db);
      db.pragma(`user_version = ${version + 1}`);
    })();
  }
}
