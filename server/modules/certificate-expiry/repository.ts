import type Database from 'better-sqlite3';
import { seal, unseal } from '../../core/crypto.js';

export const SETTINGS_KEY = 'certificate_expiry_digest_settings';
export const WEBHOOK_URL_KEY = 'notifications_webhook_url';
export const DEDICATED_WEBHOOK_URL_KEY = 'certificate_expiry_dedicated_webhook_url';
export const DIGEST_EVENT = 'certificate.expiry.digest';

export type AccountRef = { key: string; dataUserId: string; connectionId: string | null };

export type CertificateRow = {
  processId: string;
  protocol: string;
  type: string;
  payload: string;
  buildingId: string;
  buildingName: string;
};

export type BuildingSource = { id: string; source_connection_id: string | null; remote_id: string | null; payload: string };

export type DigestItemRecord = {
  buildingId: string;
  processId: string;
  certificateType: 'AVCB' | 'CLCB';
  validUntil: string;
  thresholdDays: number;
};

export type DeliveryState = {
  id: number;
  event: string;
  status: 'sending' | 'failed' | 'delivered';
  attempts: number;
  lastAttemptAt: string | null;
  lastHttpStatus: number | null;
  lastError: string;
  automaticAttempts: number;
};

export type DeliverySource = 'automatic' | 'manual';

export type NewDigest<T extends DigestItemRecord> = {
  ownerUserId: string;
  account: AccountRef;
  localDate: string;
  timeZone: string;
  occurredAt: string;
  items: T[];
  buildPayload: (freshItems: T[]) => { eventId: string; title: string; message: string; accountLabel: string; payload: object };
};

export function createRepository(db: Database.Database) {
  const readSetting = (key: string) => {
    const row = db.prepare('SELECT value_ciphertext FROM settings WHERE key = ?').get(key) as { value_ciphertext: string } | undefined;
    return row ? unseal(row.value_ciphertext) : undefined;
  };

  const deliveryState = (ownerUserId: string, deliveryId: number) => db.prepare(`SELECT w.id,w.event,w.status,w.attempts,w.last_attempt_at AS lastAttemptAt,
      w.last_http_status AS lastHttpStatus,w.last_error AS lastError,COALESCE(d.automatic_attempts,0) AS automaticAttempts
    FROM webhook_deliveries w LEFT JOIN certificate_expiry_digests d ON d.delivery_id=w.id
    WHERE w.id=? AND w.user_id=?`).get(deliveryId, ownerUserId) as DeliveryState | undefined;

  return {
    getSettingsJson: () => readSetting(SETTINGS_KEY),

    getLastCheck: (ownerUserId: string) => db.prepare('SELECT local_date AS localDate, time_zone AS timeZone, created_at AS checkedAt FROM certificate_expiry_digests WHERE owner_user_id=? ORDER BY created_at DESC, id DESC LIMIT 1').get(ownerUserId) as { localDate: string; timeZone: string; checkedAt: string } | undefined ?? null,

    saveSettingsJson(value: string) {
      db.prepare(`INSERT INTO settings(key, value_ciphertext, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_ciphertext = excluded.value_ciphertext, updated_at = excluded.updated_at`)
        .run(SETTINGS_KEY, seal(value), new Date().toISOString());
    },

    getWebhookUrl: () => readSetting(DEDICATED_WEBHOOK_URL_KEY) || readSetting(WEBHOOK_URL_KEY),

    hasDedicatedWebhookUrl: () => Boolean(readSetting(DEDICATED_WEBHOOK_URL_KEY)),

    saveDedicatedWebhookUrl(value: string) {
      db.prepare(`INSERT INTO settings(key, value_ciphertext, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_ciphertext = excluded.value_ciphertext, updated_at = excluded.updated_at`)
        .run(DEDICATED_WEBHOOK_URL_KEY, seal(value), new Date().toISOString());
    },

    deleteDedicatedWebhookUrl() {
      db.prepare('DELETE FROM settings WHERE key = ?').run(DEDICATED_WEBHOOK_URL_KEY);
    },

    listOwnerIds() {
      const rows = db.prepare(`SELECT u.id FROM users u WHERE u.demo=0
        AND NOT EXISTS (SELECT 1 FROM fenix_connections fc WHERE fc.data_user_id=u.id) ORDER BY u.id`).all() as Array<{ id: string }>;
      return rows.map((row) => row.id);
    },

    listEligibleConnections(ownerUserId: string): AccountRef[] {
      const rows = db.prepare(`SELECT id,data_user_id AS dataUserId FROM fenix_connections
        WHERE owner_user_id=? AND certificate_expiry_enabled=1 AND paused=0 AND status='active' ORDER BY created_at,id`).all(ownerUserId) as Array<{ id: string; dataUserId: string }>;
      return rows.map((row) => ({ key: `connection:${row.id}`, dataUserId: row.dataUserId, connectionId: row.id }));
    },

    lastSyncSucceeded(dataUserId: string) {
      const row = db.prepare('SELECT status FROM sync_runs WHERE user_id=? ORDER BY id DESC LIMIT 1').get(dataUserId) as { status: string } | undefined;
      return row?.status === 'success';
    },

    listCertificateRows(account: AccountRef) {
      return db.prepare(`SELECT p.id AS processId,p.protocol,p.type,p.payload,
          COALESCE(NULLIF(TRIM(b.id),''),NULLIF(TRIM(p.building_id),''),'unlinked:' || p.id) AS buildingId,
          COALESCE(NULLIF(TRIM(b.reference),''),'Edificação sem referência') AS buildingName
        FROM processes p
        LEFT JOIN buildings b ON b.id=p.building_id AND b.user_id=p.user_id AND b.source_connection_id IS p.source_connection_id
        WHERE p.user_id=? AND p.source_connection_id IS ?`).all(account.dataUserId, account.connectionId) as CertificateRow[];
    },

    getBuildingSource(account: AccountRef, buildingId: string) {
      return db.prepare(`SELECT id,source_connection_id,remote_id,payload FROM buildings
        WHERE id=? AND user_id=? AND source_connection_id IS ?`).get(buildingId, account.dataUserId, account.connectionId) as BuildingSource | undefined;
    },

    getOdooProjectId(ownerUserId: string, buildingId: string) {
      const row = db.prepare('SELECT odoo_project_id FROM odoo_project_links WHERE owner_user_id=? AND building_id=?').get(ownerUserId, buildingId) as { odoo_project_id: number } | undefined;
      return row?.odoo_project_id ?? null;
    },

    createDigest<T extends DigestItemRecord>(input: NewDigest<T>) {
      return db.transaction(() => {
        const created = db.prepare('INSERT OR IGNORE INTO certificate_expiry_digests(owner_user_id,account_key,local_date,time_zone,created_at) VALUES (?,?,?,?,?)')
          .run(input.ownerUserId, input.account.key, input.localDate, input.timeZone, input.occurredAt);
        if (created.changes === 0) return null;
        const digestId = Number(created.lastInsertRowid);
        const insertItem = db.prepare(`INSERT OR IGNORE INTO certificate_expiry_digest_items
          (digest_id,owner_user_id,account_key,building_id,process_id,certificate_type,valid_until,threshold_days) VALUES (?,?,?,?,?,?,?,?)`);
        const fresh = input.items.filter((item) => insertItem.run(
          digestId, input.ownerUserId, input.account.key, item.buildingId, item.processId, item.certificateType, item.validUntil, item.thresholdDays
        ).changes === 1);
        if (fresh.length === 0) {
          if (input.items.length === 0) return { deliveryId: null, payload: null, items: fresh };
          db.prepare('DELETE FROM certificate_expiry_digests WHERE id=?').run(digestId);
          return null;
        }
        const built = input.buildPayload(fresh);
        const delivery = db.prepare(`INSERT INTO webhook_deliveries
          (user_id,source_connection_id,event_id,event,title,message,building_name,process_id,protocol,documents_json,payload_ciphertext,status,attempts,created_at)
          VALUES (?,?,?,?,?,?,?,'',?,'[]',?,'sending',0,?)`).run(
          input.ownerUserId, input.account.connectionId, built.eventId, DIGEST_EVENT, built.title, built.message,
          built.accountLabel, `${fresh.length} certificado(s)`, seal(JSON.stringify(built.payload)), input.occurredAt
        );
        const deliveryId = Number(delivery.lastInsertRowid);
        db.prepare('UPDATE certificate_expiry_digests SET delivery_id=? WHERE id=?').run(deliveryId, digestId);
        return { deliveryId, payload: built.payload, items: fresh };
      })();
    },

    listDigestDeliveries(ownerUserId: string) {
      const rows = db.prepare('SELECT delivery_id AS id FROM certificate_expiry_digests WHERE owner_user_id=? AND delivery_id IS NOT NULL').all(ownerUserId) as Array<{ id: number }>;
      return rows.map((row) => deliveryState(ownerUserId, row.id)).filter((row): row is DeliveryState => Boolean(row));
    },

    digestExists: (ownerUserId: string, accountKey: string, localDate: string) =>
      Boolean(db.prepare('SELECT 1 FROM certificate_expiry_digests WHERE owner_user_id=? AND account_key=? AND local_date=?').get(ownerUserId, accountKey, localDate)),

    getDelivery: deliveryState,

    getDeliveryPayload(ownerUserId: string, deliveryId: number) {
      const row = db.prepare('SELECT payload_ciphertext FROM webhook_deliveries WHERE id=? AND user_id=?').get(deliveryId, ownerUserId) as { payload_ciphertext: string } | undefined;
      return row ? JSON.parse(unseal(row.payload_ciphertext)) as { eventId: string } : undefined;
    },

    claimAttempt(ownerUserId: string, deliveryId: number, source: DeliverySource, maxAutomatic: number, now: string) {
      return db.transaction(() => {
        const claimed = db.prepare(`UPDATE webhook_deliveries SET status='sending',attempts=attempts+1,last_attempt_at=?,last_error='',last_http_status=NULL
          WHERE id=? AND user_id=? AND event=? AND ${source === 'manual' ? "status='failed'" : "status IN ('sending','failed')"}
          AND (?='manual' OR COALESCE((SELECT automatic_attempts FROM certificate_expiry_digests WHERE delivery_id=webhook_deliveries.id),0)<?)`)
          .run(now, deliveryId, ownerUserId, DIGEST_EVENT, source, maxAutomatic);
        if (claimed.changes !== 1) return null;
        if (source === 'automatic') db.prepare('UPDATE certificate_expiry_digests SET automatic_attempts=automatic_attempts+1 WHERE delivery_id=?').run(deliveryId);
        return deliveryState(ownerUserId, deliveryId) ?? null;
      })();
    },

    recordSuccess(ownerUserId: string, deliveryId: number, source: DeliverySource, attemptAt: string) {
      db.prepare("UPDATE webhook_deliveries SET status='delivered',last_http_status=200,last_error='',delivered_at=? WHERE id=? AND user_id=?")
        .run(new Date().toISOString(), deliveryId, ownerUserId);
      db.prepare("INSERT INTO webhook_delivery_attempts (delivery_id,source,status,http_status,error,attempted_at) VALUES (?,?,'delivered',200,'',?)")
        .run(deliveryId, source, attemptAt);
    },

    recordFailure(ownerUserId: string, deliveryId: number, source: DeliverySource, attemptAt: string, httpStatus: number | null, safeError: string) {
      db.prepare("UPDATE webhook_deliveries SET status='failed',last_http_status=?,last_error=? WHERE id=? AND user_id=?")
        .run(httpStatus, safeError, deliveryId, ownerUserId);
      db.prepare("INSERT INTO webhook_delivery_attempts (delivery_id,source,status,http_status,error,attempted_at) VALUES (?,?,'failed',?,?,?)")
        .run(deliveryId, source, httpStatus, safeError, attemptAt);
    }
  };
}

export type CertificateExpiryRepository = ReturnType<typeof createRepository>;
