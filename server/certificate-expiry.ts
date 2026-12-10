import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import type { CertificateExpiryDigestPayload, WebhookPayload } from './webhook.js';

export const CERTIFICATE_EXPIRY_SETTINGS_KEY = 'certificate_expiry_digest_settings';
export const CERTIFICATE_EXPIRY_MAX_AUTOMATIC_ATTEMPTS = 4;
const CERTIFICATE_EXPIRY_RETRY_BASE_DELAY_MS = 15 * 60_000;
const CERTIFICATE_EXPIRY_RETRY_MAX_DELAY_MS = 6 * 60 * 60_000;

export function certificateExpiryIdempotencyKey(eventId: string): string {
  return `fenix-certificate-expiry:${eventId}`;
}

export function certificateExpiryRetryDelayMs(attemptNumber: number): number {
  const attempt = Math.max(1, Math.floor(attemptNumber) || 1);
  return Math.min(250 * 2 ** (attempt - 1), 2_000);
}

export function certificateExpiryDeferredRetryDelayMs(previousAttempts: number): number {
  const attempt = Math.max(1, Math.floor(previousAttempts) || 1);
  return Math.min(CERTIFICATE_EXPIRY_RETRY_BASE_DELAY_MS * 2 ** (attempt - 1), CERTIFICATE_EXPIRY_RETRY_MAX_DELAY_MS);
}

export function shouldRetryCertificateExpiryDelivery(
  previousAttempts: number,
  httpStatus: number | null,
  errorCode: string | null
): boolean {
  if (!Number.isSafeInteger(previousAttempts) || previousAttempts < 1 || previousAttempts >= CERTIFICATE_EXPIRY_MAX_AUTOMATIC_ATTEMPTS) return false;
  if (httpStatus !== null) return httpStatus === 408 || httpStatus === 425 || httpStatus === 429 || (httpStatus >= 500 && httpStatus <= 599);
  return ['ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH', 'PROCESS_INTERRUPTED'].includes(errorCode ?? '');
}

export type CertificateExpiryDeliveryRetryState = {
  status: 'sending' | 'failed' | 'delivered';
  attempts: number;
  lastAttemptAt: string | null;
  httpStatus: number | null;
  errorCode: string | null;
};

export function isCertificateExpiryDeliveryRetryDue(
  state: CertificateExpiryDeliveryRetryState,
  now: Date
): boolean {
  if (state.status === 'delivered' || state.attempts >= CERTIFICATE_EXPIRY_MAX_AUTOMATIC_ATTEMPTS) return false;
  if (state.attempts === 0) return state.status === 'sending';
  const errorCode = state.status === 'sending' ? 'PROCESS_INTERRUPTED' : state.errorCode;
  if (!shouldRetryCertificateExpiryDelivery(state.attempts, state.httpStatus, errorCode)) return false;
  const lastAttemptAt = Date.parse(state.lastAttemptAt ?? '');
  return Number.isFinite(lastAttemptAt) && now.getTime() >= lastAttemptAt + certificateExpiryDeferredRetryDelayMs(state.attempts);
}

export function canManuallyRetryCertificateExpiryDelivery(
  status: 'sending' | 'failed' | 'delivered',
  attempts: number,
  lastAttemptAt: string | null,
  now: Date
): boolean {
  if (status !== 'failed') return false;
  if (attempts >= CERTIFICATE_EXPIRY_MAX_AUTOMATIC_ATTEMPTS) return true;
  if (attempts === 0) return true;
  const timestamp = Date.parse(lastAttemptAt ?? '');
  return Number.isFinite(timestamp) && now.getTime() >= timestamp + certificateExpiryDeferredRetryDelayMs(attempts);
}

export type CertificateExpirySettings = {
  days: number[];
  time: string;
  timeZone: string;
  includePrimary: boolean;
};

export const DEFAULT_CERTIFICATE_EXPIRY_SETTINGS: CertificateExpirySettings = {
  days: [30],
  time: '08:00',
  timeZone: 'America/Bahia',
  includePrimary: false
};

export type CertificateExpiryAccount = {
  key: string;
  dataUserId: string;
  connectionId: string | null;
  label: string;
};

export type CertificateExpiryConnection = {
  id: string;
  dataUserId: string;
  label: string;
  status: string;
  paused: number | boolean;
  webhookEnabled: number | boolean;
};

export type CertificateExpiryItem = {
  processId: string;
  buildingId: string;
  buildingName: string;
  certificateType: 'AVCB' | 'CLCB';
  validUntil: string;
  daysRemaining: number;
  thresholdDays: number;
  protocol: string;
};

type CertificateProcessRow = {
  id: string;
  protocol: string;
  type: string;
  payload: string;
  buildingId?: string | null;
  buildingName?: string | null;
};

type DigestPreparation = {
  ownerUserId: string;
  account: CertificateExpiryAccount;
  localDate: string;
  timeZone: string;
  occurredAt: string;
  items: CertificateExpiryItem[];
};

export type CertificateExpiryDeliveryAdapters = {
  createDeliveryRecord: (ownerUserId: string, payload: CertificateExpiryDigestPayload, sourceConnectionId: string | null) => number;
  getDeliveryPayload: (ownerUserId: string, deliveryId: number) => WebhookPayload | undefined;
  deliver: (
    ownerUserId: string,
    url: string,
    payload: WebhookPayload,
    production: boolean,
    deliveryId: number,
    sourceConnectionId: string | null
  ) => Promise<unknown>;
};

const activeOwners = new Set<string>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function parseCertificateExpirySettings(value: unknown): CertificateExpirySettings {
  if (!isRecord(value)) throw new Error('Informe os dias, horário, fuso e opt-in da conta principal.');
  const { days, time, timeZone, includePrimary } = value;
  if (!Array.isArray(days) || days.length > 20 || days.some((day) => !Number.isSafeInteger(day) || Number(day) <= 0)) {
    throw new Error('Os dias devem ser números inteiros positivos, com no máximo 20 opções.');
  }
  const normalizedDays = days as number[];
  if (new Set(normalizedDays).size !== normalizedDays.length) throw new Error('Os dias de antecedência não podem se repetir.');
  if (normalizedDays.some((day, index) => index > 0 && normalizedDays[index - 1] >= day)) {
    throw new Error('Ordene os dias de antecedência do menor para o maior.');
  }
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error('Informe o horário local no formato HH:mm.');
  }
  if (typeof timeZone !== 'string' || !isValidIanaTimeZone(timeZone)) {
    throw new Error('Informe um fuso horário IANA válido.');
  }
  if (typeof includePrimary !== 'boolean') throw new Error('Informe se a conta principal participa dos avisos.');
  return { days: [...normalizedDays], time, timeZone, includePrimary };
}

export function certificateExpirySettingsFromStored(value: string | undefined): CertificateExpirySettings {
  if (!value) return { ...DEFAULT_CERTIFICATE_EXPIRY_SETTINGS, days: [...DEFAULT_CERTIFICATE_EXPIRY_SETTINGS.days] };
  try {
    return parseCertificateExpirySettings(JSON.parse(value) as unknown);
  } catch {
    return { ...DEFAULT_CERTIFICATE_EXPIRY_SETTINGS, days: [...DEFAULT_CERTIFICATE_EXPIRY_SETTINGS.days] };
  }
}

export function isValidIanaTimeZone(value: string): boolean {
  if (!/^(?:UTC|GMT|[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)+)$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export type LocalDateTime = {
  localDate: string;
  hour: number;
  minute: number;
};

export function localDateTimeAt(date: Date, timeZone: string): LocalDateTime {
  const values = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date);
  const parts = Object.fromEntries(values.map(({ type, value }) => [type, value]));
  return {
    localDate: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    minute: Number(parts.minute)
  };
}

export function isCertificateExpiryDigestDue(date: Date, settings: CertificateExpirySettings): boolean {
  const local = localDateTimeAt(date, settings.timeZone);
  const [scheduledHour, scheduledMinute] = settings.time.split(':').map(Number);
  return local.hour * 60 + local.minute >= scheduledHour * 60 + scheduledMinute;
}

function officialDateOnly(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1000 || year > 9999) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  if (value.includes('T') && !Number.isFinite(Date.parse(value))) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function dateOrdinal(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`) / 86_400_000;
}

export function daysBetweenDateOnly(from: string, to: string): number {
  return dateOrdinal(to) - dateOrdinal(from);
}

export function certificateTypeFromLabels(...labels: Array<string | null | undefined>): 'AVCB' | 'CLCB' | null {
  const normalized = labels.filter((value): value is string => Boolean(value))
    .join(' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
  const avcb = /(?:^|[^a-z0-9])avcb(?:[^a-z0-9]|$)/.test(normalized);
  const clcb = /(?:^|[^a-z0-9])clcb(?:[^a-z0-9]|$)/.test(normalized);
  if (avcb === clcb) return null;
  return avcb ? 'AVCB' : 'CLCB';
}

function protocolLabel(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 120);
}

function officialFenixMetaFromPayload(payloadText: string): { validUntil: string | null; typeSlug: string | null } {
  try {
    const payload: unknown = JSON.parse(payloadText);
    if (!isRecord(payload) || !isRecord(payload.fenixMeta)) return { validUntil: null, typeSlug: null };
    const typeSlug = typeof payload.fenixMeta.tipoSolicitacaoSlug === 'string' ? payload.fenixMeta.tipoSolicitacaoSlug : null;
    return { validUntil: officialDateOnly(payload.fenixMeta.dataValidade), typeSlug };
  } catch {
    return { validUntil: null, typeSlug: null };
  }
}

export function buildCertificateExpiryItems(
  processes: CertificateProcessRow[],
  settings: CertificateExpirySettings,
  localDate: string
): CertificateExpiryItem[] {
  const items: CertificateExpiryItem[] = [];
  for (const process of processes) {
    const meta = officialFenixMetaFromPayload(process.payload);
    const certificateType = certificateTypeFromLabels(process.type, meta.typeSlug);
    const validUntil = meta.validUntil;
    if (!certificateType || !validUntil) continue;
    const daysRemaining = daysBetweenDateOnly(localDate, validUntil);
    if (daysRemaining < 1 || !settings.days.includes(daysRemaining)) continue;
    items.push({
      processId: protocolLabel(process.id),
      buildingId: protocolLabel(process.buildingId).slice(0, 120) || `unlinked:${protocolLabel(process.id)}`,
      buildingName: protocolLabel(process.buildingName).slice(0, 80) || 'Edificação sem referência',
      certificateType,
      validUntil,
      daysRemaining,
      thresholdDays: daysRemaining,
      protocol: protocolLabel(process.protocol)
    });
  }
  return items.sort((left, right) =>
    left.thresholdDays - right.thresholdDays ||
    left.certificateType.localeCompare(right.certificateType) ||
    left.protocol.localeCompare(right.protocol)
  );
}

export function selectEligibleCertificateExpiryAccounts(
  ownerUserId: string,
  includePrimary: boolean,
  connections: CertificateExpiryConnection[]
): CertificateExpiryAccount[] {
  const accounts: CertificateExpiryAccount[] = includePrimary
    ? [{ key: 'primary', dataUserId: ownerUserId, connectionId: null, label: 'Conta principal' }]
    : [];
  for (const connection of connections) {
    if (connection.webhookEnabled !== 1 && connection.webhookEnabled !== true) continue;
    if (connection.paused === 1 || connection.paused === true || connection.status !== 'active') continue;
    accounts.push({
      key: `connection:${connection.id}`,
      dataUserId: connection.dataUserId,
      connectionId: connection.id,
      label: 'Conta conectada'
    });
  }
  return accounts;
}

export function certificateExpiryDigestOwnerIds(database: Database.Database): string[] {
  const rows = database.prepare(`SELECT u.id FROM users u
    WHERE u.demo=0
      AND NOT EXISTS (SELECT 1 FROM fenix_connections fc WHERE fc.data_user_id=u.id)
    ORDER BY u.id`).all() as Array<{ id: string }>;
  return rows.map(({ id }) => id);
}

export function createCertificateExpirySchema(database: Database.Database): void {
  database.exec('CREATE TABLE IF NOT EXISTS certificate_expiry_digests (' +
    'id INTEGER PRIMARY KEY AUTOINCREMENT,' +
    'owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,' +
    'account_key TEXT NOT NULL,' +
    'local_date TEXT NOT NULL,' +
    'time_zone TEXT NOT NULL,' +
    'delivery_id INTEGER,' +
    'created_at TEXT NOT NULL,' +
    'UNIQUE(owner_user_id, account_key, local_date)' +
  ')');
  database.exec('CREATE INDEX IF NOT EXISTS certificate_expiry_digests_delivery ON certificate_expiry_digests(delivery_id)');
  database.exec("CREATE TABLE IF NOT EXISTS certificate_expiry_digest_items (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT," +
    "digest_id INTEGER NOT NULL REFERENCES certificate_expiry_digests(id) ON DELETE CASCADE," +
    "owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE," +
    "account_key TEXT NOT NULL," +
    "process_id TEXT NOT NULL," +
    "certificate_key TEXT NOT NULL," +
    "certificate_type TEXT NOT NULL CHECK(certificate_type IN ('AVCB', 'CLCB'))," +
    "valid_until TEXT NOT NULL," +
    "threshold_days INTEGER NOT NULL CHECK(threshold_days > 0)," +
    "UNIQUE(owner_user_id, account_key, process_id, certificate_key, valid_until, threshold_days)" +
  ")");
}

function payloadForDigest(input: DigestPreparation, items: CertificateExpiryItem[]): CertificateExpiryDigestPayload {
  return {
    type: 'certificate.expiry.digest',
    eventId: randomUUID(),
    event: 'certificate.expiry.digest',
    title: 'Aviso de validade de certificado AVCB/CLCB',
    message: `${items.length} certificado(s) atingem o prazo configurado em ${input.localDate}.`,
    occurredAt: input.occurredAt,
    localDate: input.localDate,
    timeZone: input.timeZone,
    account: { reference: input.account.key, label: input.account.label },
    certificates: items.map(({ buildingId, buildingName, certificateType, protocol, validUntil, daysRemaining, thresholdDays }) => ({
      buildingId, buildingName, certificateType, protocol, validUntil, daysRemaining, thresholdDays
    }))
  };
}

export function certificateExpiryDeliveryLogSummary(payload: CertificateExpiryDigestPayload) {
  return {
    eventId: payload.eventId,
    event: payload.event,
    title: payload.title,
    message: payload.message,
    buildingName: payload.account.label,
    processId: '',
    protocol: `${payload.certificates.length} certificado(s)`
  };
}

export function prepareCertificateExpiryDigest(
  database: Database.Database,
  input: DigestPreparation,
  createDelivery: (payload: CertificateExpiryDigestPayload, sourceConnectionId: string | null) => number
): { deliveryId: number; payload: CertificateExpiryDigestPayload; items: CertificateExpiryItem[] } | null {
  const prepare = database.transaction(() => {
    const digestResult = database.prepare('INSERT OR IGNORE INTO certificate_expiry_digests(owner_user_id,account_key,local_date,time_zone,created_at) VALUES (?,?,?,?,?)')
      .run(input.ownerUserId, input.account.key, input.localDate, input.timeZone, input.occurredAt);
    if (digestResult.changes === 0) return null;
    const digestId = Number(digestResult.lastInsertRowid);
    const insertItem = database.prepare('INSERT OR IGNORE INTO certificate_expiry_digest_items(digest_id,owner_user_id,account_key,process_id,certificate_key,certificate_type,valid_until,threshold_days) VALUES (?,?,?,?,?,?,?,?)');
    const freshItems: CertificateExpiryItem[] = [];
    for (const item of input.items) {
      const result = insertItem.run(
        digestId, input.ownerUserId, input.account.key, item.processId,
        `${item.buildingId}:${item.certificateType}:${item.processId}`, item.certificateType, item.validUntil, item.thresholdDays
      );
      if (result.changes === 1) freshItems.push(item);
    }
    if (freshItems.length === 0) {
      database.prepare('DELETE FROM certificate_expiry_digests WHERE id=?').run(digestId);
      return null;
    }
    const payload = payloadForDigest(input, freshItems);
    const deliveryId = createDelivery(payload, input.account.connectionId);
    database.prepare('UPDATE certificate_expiry_digests SET delivery_id=? WHERE id=?').run(deliveryId, digestId);
    return { deliveryId, payload, items: freshItems };
  });
  return prepare();
}

export function existingCertificateExpiryDelivery(
  database: Database.Database,
  ownerUserId: string,
  accountKey: string,
  localDate: string,
  now: Date
): { exists: false } | { exists: true; deliveryId: number | null } {
  const row = database.prepare(`SELECT d.delivery_id,w.status,w.attempts,w.last_attempt_at,w.last_http_status,w.last_error
    FROM certificate_expiry_digests d LEFT JOIN webhook_deliveries w ON w.id=d.delivery_id AND w.user_id=d.owner_user_id
    WHERE d.owner_user_id=? AND d.account_key=? AND d.local_date=?`).get(ownerUserId, accountKey, localDate) as {
      delivery_id: number | null;
      status: 'sending' | 'failed' | 'delivered' | null;
      attempts: number | null;
      last_attempt_at: string | null;
      last_http_status: number | null;
      last_error: string | null;
    } | undefined;
  if (!row) return { exists: false };
  if (row.delivery_id === null || row.status === null || row.attempts === null) return { exists: true, deliveryId: null };
  const errorCode = row.last_error?.startsWith('Falha de rede no webhook (')
    ? row.last_error.slice('Falha de rede no webhook ('.length).split(')')[0] || null
    : null;
  const retryDue = isCertificateExpiryDeliveryRetryDue({
    status: row.status,
    attempts: Number(row.attempts),
    lastAttemptAt: row.last_attempt_at,
    httpStatus: row.last_http_status === null ? null : Number(row.last_http_status),
    errorCode
  }, now);
  return { exists: true, deliveryId: retryDue ? Number(row.delivery_id) : null };
}

function accountHasSuccessfulSync(database: Database.Database, dataUserId: string): boolean {
  const row = database.prepare('SELECT status FROM sync_runs WHERE user_id=? ORDER BY id DESC LIMIT 1').get(dataUserId) as { status: string } | undefined;
  return row?.status === 'success';
}

function rowsForAccount(database: Database.Database, account: CertificateExpiryAccount): CertificateProcessRow[] {
  return database.prepare(`SELECT p.id,p.protocol,p.type,p.payload,
      COALESCE(NULLIF(TRIM(b.id), ''), NULLIF(TRIM(p.building_id), ''), 'unlinked:' || p.id) AS buildingId,
      COALESCE(NULLIF(TRIM(b.reference), ''), 'Edificação sem referência') AS buildingName
    FROM processes p
    LEFT JOIN buildings b ON b.id=p.building_id AND b.user_id=p.user_id AND b.source_connection_id IS p.source_connection_id
    WHERE p.user_id=? AND p.source_connection_id IS ?`).all(account.dataUserId, account.connectionId) as CertificateProcessRow[];
}

function isDigestPayload(payload: WebhookPayload | undefined): payload is CertificateExpiryDigestPayload {
  return Boolean(payload && 'type' in payload && payload.type === 'certificate.expiry.digest');
}

export async function dispatchDueCertificateExpiryDigests(
  database: Database.Database,
  ownerUserId: string,
  settings: CertificateExpirySettings,
  webhookUrl: string,
  production: boolean,
  now: Date,
  adapters: CertificateExpiryDeliveryAdapters
): Promise<void> {
  if (activeOwners.has(ownerUserId)) return;
  activeOwners.add(ownerUserId);
  try {
    const local = localDateTimeAt(now, settings.timeZone);
    const [scheduledHour, scheduledMinute] = settings.time.split(':').map(Number);
    if (local.hour * 60 + local.minute < scheduledHour * 60 + scheduledMinute) return;
    const connections = database.prepare(`SELECT id,data_user_id AS dataUserId,label,status,paused,webhook_enabled AS webhookEnabled
      FROM fenix_connections WHERE owner_user_id=? AND webhook_enabled=1 AND paused=0 AND status='active'`).all(ownerUserId) as CertificateExpiryConnection[];
    const accounts = selectEligibleCertificateExpiryAccounts(ownerUserId, settings.includePrimary, connections);
    for (const account of accounts) {
      const existing = existingCertificateExpiryDelivery(database, ownerUserId, account.key, local.localDate, now);
      if (existing.exists) {
        if (existing.deliveryId !== null) {
          const payload = adapters.getDeliveryPayload(ownerUserId, existing.deliveryId);
          if (isDigestPayload(payload)) await adapters.deliver(ownerUserId, webhookUrl, payload, production, existing.deliveryId, account.connectionId);
        }
        continue;
      }
      if (!accountHasSuccessfulSync(database, account.dataUserId)) continue;
      const items = buildCertificateExpiryItems(rowsForAccount(database, account), settings, local.localDate);
      if (items.length === 0) continue;
      const prepared = prepareCertificateExpiryDigest(database, {
        ownerUserId,
        account,
        localDate: local.localDate,
        timeZone: settings.timeZone,
        occurredAt: now.toISOString(),
        items
      }, (payload, sourceConnectionId) => adapters.createDeliveryRecord(ownerUserId, payload, sourceConnectionId));
      if (prepared) await adapters.deliver(ownerUserId, webhookUrl, prepared.payload, production, prepared.deliveryId, account.connectionId);
    }
  } finally {
    activeOwners.delete(ownerUserId);
  }
}