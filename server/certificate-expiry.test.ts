import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import type DatabaseConstructor from 'better-sqlite3';
import {
  buildCertificateExpiryItems,
  canManuallyRetryCertificateExpiryDelivery,
  certificateExpiryDeferredRetryDelayMs,
  certificateExpiryDigestOwnerIds,
  certificateExpiryDeliveryLogSummary,
  certificateExpiryIdempotencyKey,
  certificateExpiryRetryDelayMs,
  certificateExpirySettingsFromStored,
  createCertificateExpirySchema,
  DEFAULT_CERTIFICATE_EXPIRY_SETTINGS,
  daysBetweenDateOnly,
  dispatchDueCertificateExpiryDigests,
  isCertificateExpiryDeliveryRetryDue,
  isCertificateExpiryDigestDue,
  isValidIanaTimeZone,
  localDateTimeAt,
  parseCertificateExpirySettings,
  prepareCertificateExpiryDigest,
  selectEligibleCertificateExpiryAccounts,
  shouldRetryCertificateExpiryDelivery
} from './certificate-expiry.js';
import type { WebhookPayload } from './webhook.js';
import { sanitizeWebhookFailure } from './webhook-failure.js';

const Database = createRequire(import.meta.url)('better-sqlite3') as typeof DatabaseConstructor;
const baseSettings = { days: [30], time: '08:00', timeZone: 'America/Bahia', includePrimary: true };

type FixtureProcess = {
  id: string;
  protocol: string;
  type: string;
  payload: string;
  buildingId?: string;
  buildingName?: string;
  address?: string;
};

function processFixture(overrides: Partial<FixtureProcess> = {}): FixtureProcess {
  return {
    id: 'process-1',
    protocol: 'P-1',
    type: 'AVCB',
    buildingId: 'building-1',
    buildingName: 'Edificação Sintética',
    payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-05-31' } }),
    ...overrides
  };
}

function dateAfter(date: string, days: number): string {
  const result = new Date(date + 'T00:00:00.000Z');
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

function persistenceDatabase() {
  const database = new Database(':memory:');
  database.pragma('foreign_keys = ON');
  database.exec('CREATE TABLE users (id TEXT PRIMARY KEY)');
  database.exec("INSERT INTO users(id) VALUES ('owner')");
  createCertificateExpirySchema(database);
  return database;
}

function dispatchDatabase() {
  const database = new Database(':memory:');
  database.pragma('foreign_keys = ON');
  database.exec('CREATE TABLE users (id TEXT PRIMARY KEY, demo INTEGER NOT NULL DEFAULT 0)');
  database.exec('CREATE TABLE sync_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT, status TEXT NOT NULL, message TEXT)');
  database.exec('CREATE TABLE buildings (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, source_connection_id TEXT, reference TEXT NOT NULL, address TEXT NOT NULL DEFAULT "", payload TEXT NOT NULL DEFAULT "{}", updated_at TEXT NOT NULL)');
  database.exec('CREATE TABLE processes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, source_connection_id TEXT, building_id TEXT NOT NULL, protocol TEXT NOT NULL, type TEXT NOT NULL, updated_at TEXT NOT NULL, payload TEXT NOT NULL)');
  database.exec('CREATE TABLE fenix_connections (id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, data_user_id TEXT NOT NULL, label TEXT NOT NULL, status TEXT NOT NULL, paused INTEGER NOT NULL, webhook_enabled INTEGER NOT NULL)');
  database.exec('CREATE TABLE webhook_deliveries (id INTEGER PRIMARY KEY, user_id TEXT NOT NULL, source_connection_id TEXT, status TEXT NOT NULL, attempts INTEGER NOT NULL, last_attempt_at TEXT, last_http_status INTEGER, last_error TEXT)');
  database.exec("INSERT INTO users(id,demo) VALUES ('owner',0),('data-1',0),('data-2',0)");
  createCertificateExpirySchema(database);
  return database;
}

function insertSync(database: InstanceType<typeof Database>, userId: string, status = 'success') {
  database.prepare('INSERT INTO sync_runs(user_id,started_at,completed_at,status,message) VALUES (?,?,?,?,?)')
    .run(userId, '2027-05-01T10:00:00.000Z', '2027-05-01T10:30:00.000Z', status, '');
}

function insertBuildingAndProcess(
  database: InstanceType<typeof Database>,
  userId: string,
  sourceConnectionId: string | null,
  buildingId: string,
  buildingName: string,
  processId: string,
  protocol: string,
  validUntil = '2027-05-31'
) {
  database.prepare('INSERT INTO buildings(id,user_id,source_connection_id,reference,address,payload,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run(buildingId, userId, sourceConnectionId, buildingName, 'Endereço Sentinela Completo', '{}', '2027-05-01T10:00:00.000Z');
  database.prepare('INSERT INTO processes(id,user_id,source_connection_id,building_id,protocol,type,updated_at,payload) VALUES (?,?,?,?,?,?,?,?)')
    .run(processId, userId, sourceConnectionId, buildingId, protocol, 'AVCB', '2027-05-01T10:00:00.000Z', JSON.stringify({ fenixMeta: { dataValidade: validUntil } }));
}

function digestInput(overrides: { localDate?: string; validUntil?: string } = {}) {
  const localDate = overrides.localDate ?? '2027-05-01';
  const validUntil = overrides.validUntil ?? '2027-05-31';
  return {
    ownerUserId: 'owner',
    account: { key: 'primary', dataUserId: 'owner', connectionId: null, label: 'Conta principal' },
    localDate,
    timeZone: 'America/Bahia',
    occurredAt: '2027-05-01T11:00:00.000Z',
    items: buildCertificateExpiryItems([processFixture({
      payload: JSON.stringify({ fenixMeta: { dataValidade: validUntil } })
    })], baseSettings, localDate)
  };
}

export function registerCertificateExpiryTests(register: typeof test): void {
  register('D01 AVCB oficial dentro do limiar gera entrada com tipo e data corretos', () => {
    const items = buildCertificateExpiryItems([processFixture()], baseSettings, '2027-05-01');
    assert.equal(items.length, 1);
    assert.equal(items[0]?.certificateType, 'AVCB');
    assert.equal(items[0]?.validUntil, '2027-05-31');
  });

  register('D02 CLCB oficial dentro do limiar gera entrada com tipo e data corretos', () => {
    const items = buildCertificateExpiryItems([processFixture({
      type: 'Solicitação',
      payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-05-31', tipoSolicitacaoSlug: 'emissao_clcb' } })
    })], baseSettings, '2027-05-01');
    assert.equal(items.length, 1);
    assert.equal(items[0]?.certificateType, 'CLCB');
    assert.equal(items[0]?.validUntil, '2027-05-31');
  });

  register('D03 tipo de processo que não seja AVCB ou CLCB é excluído', () => {
    assert.deepEqual(buildCertificateExpiryItems([processFixture({ type: 'Projeto técnico' })], baseSettings, '2027-05-01'), []);
  });

  register('D04 validade ausente, vazia, malformada ou impossível não cria aviso falso', () => {
    const invalid = [
      processFixture({ id: 'missing', payload: JSON.stringify({ estimatedValidityDate: '2027-05-31' }) }),
      processFixture({ id: 'empty', payload: JSON.stringify({ fenixMeta: { dataValidade: '' } }) }),
      processFixture({ id: 'format', payload: JSON.stringify({ fenixMeta: { dataValidade: '31/05/2027' } }) }),
      processFixture({ id: 'impossible', payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-02-29' } }) }),
      processFixture({ id: 'malformed', payload: '{not-json' })
    ];
    const items = buildCertificateExpiryItems([...invalid, processFixture({ id: 'valid' })], baseSettings, '2027-05-01');
    assert.deepEqual(items.map((item) => item.processId), ['valid']);
  });

  register('D05 D-1 e D+1 ficam de fora e o limiar D é inclusivo', () => {
    const rows = [
      processFixture({ id: 'before', payload: JSON.stringify({ fenixMeta: { dataValidade: dateAfter('2027-05-01', 29) } }) }),
      processFixture({ id: 'exact', payload: JSON.stringify({ fenixMeta: { dataValidade: dateAfter('2027-05-01', 30) } }) }),
      processFixture({ id: 'after', payload: JSON.stringify({ fenixMeta: { dataValidade: dateAfter('2027-05-01', 31) } }) })
    ];
    assert.deepEqual(buildCertificateExpiryItems(rows, baseSettings, '2027-05-01').map((item) => item.processId), ['exact']);
    assert.equal(daysBetweenDateOnly('2027-05-01', '2027-05-31'), 30);
  });

  register('D06 configurações salvas voltam a carregar sem limiar fixo', () => {
    const stored = JSON.stringify({ days: [7, 30, 60], time: '09:15', timeZone: 'America/Sao_Paulo', includePrimary: true });
    assert.deepEqual(certificateExpirySettingsFromStored(stored), {
      days: [7, 30, 60], time: '09:15', timeZone: 'America/Sao_Paulo', includePrimary: true
    });
    assert.deepEqual(certificateExpirySettingsFromStored(undefined), DEFAULT_CERTIFICATE_EXPIRY_SETTINGS);
  });

  register('D07 horário e fuso salvos controlam a execução e a data local', () => {
    const schedule = { ...baseSettings, time: '09:15', timeZone: 'America/Sao_Paulo' };
    assert.equal(isCertificateExpiryDigestDue(new Date('2027-05-01T12:14:00.000Z'), schedule), false);
    assert.equal(isCertificateExpiryDigestDue(new Date('2027-05-01T12:15:00.000Z'), schedule), true);
    assert.equal(localDateTimeAt(new Date('2027-05-02T02:59:00.000Z'), 'America/Bahia').localDate, '2027-05-01');
  });

  register('D08 meia-noite, ano, bissexto e horários inexistentes/repetidos não deslocam a data', () => {
    assert.equal(daysBetweenDateOnly('2027-12-31', '2028-01-01'), 1);
    assert.equal(daysBetweenDateOnly('2028-02-28', '2028-02-29'), 1);
    assert.equal(daysBetweenDateOnly('2028-02-29', '2028-03-01'), 1);
    const springSettings = { ...baseSettings, time: '02:30', timeZone: 'America/New_York' };
    assert.deepEqual(localDateTimeAt(new Date('2027-03-14T06:59:00.000Z'), springSettings.timeZone), {
      localDate: '2027-03-14', hour: 1, minute: 59
    });
    assert.equal(isCertificateExpiryDigestDue(new Date('2027-03-14T06:59:00.000Z'), springSettings), false);
    assert.deepEqual(localDateTimeAt(new Date('2027-03-14T07:00:00.000Z'), springSettings.timeZone), {
      localDate: '2027-03-14', hour: 3, minute: 0
    });
    assert.equal(isCertificateExpiryDigestDue(new Date('2027-03-14T07:00:00.000Z'), springSettings), true);
    const fallSettings = { ...baseSettings, time: '01:30', timeZone: 'America/New_York' };
    const firstOccurrence = localDateTimeAt(new Date('2027-11-07T05:30:00.000Z'), fallSettings.timeZone);
    const repeatedOccurrence = localDateTimeAt(new Date('2027-11-07T06:30:00.000Z'), fallSettings.timeZone);
    assert.deepEqual(firstOccurrence, { localDate: '2027-11-07', hour: 1, minute: 30 });
    assert.deepEqual(repeatedOccurrence, firstOccurrence);
    assert.equal(isCertificateExpiryDigestDue(new Date('2027-11-07T05:30:00.000Z'), fallSettings), true);
    assert.equal(isCertificateExpiryDigestDue(new Date('2027-11-07T06:30:00.000Z'), fallSettings), true);
  });

  register('D09 fuso e horário inválidos são rejeitados na configuração', () => {
    assert.equal(isValidIanaTimeZone('America/Bahia'), true);
    assert.equal(isValidIanaTimeZone('Not/A_Timezone'), false);
    assert.throws(() => parseCertificateExpirySettings({ ...baseSettings, timeZone: 'Not/A_Timezone' }), /IANA válido/);
    assert.throws(() => parseCertificateExpirySettings({ ...baseSettings, time: '24:00' }), /HH:mm/);
  });

  register('D10 opt-in da conta principal e exclusão de conectadas do agendamento principal', () => {
    assert.deepEqual(selectEligibleCertificateExpiryAccounts('owner', false, []), []);
    assert.deepEqual(selectEligibleCertificateExpiryAccounts('owner', true, []).map((account) => account.key), ['primary']);
    const database = dispatchDatabase();
    database.prepare('INSERT INTO fenix_connections(id,owner_user_id,data_user_id,label,status,paused,webhook_enabled) VALUES (?,?,?,?,?,?,?)')
      .run('conn-off', 'owner', 'data-1', 'Opt-out', 'active', 0, 0);
    database.prepare('INSERT INTO fenix_connections(id,owner_user_id,data_user_id,label,status,paused,webhook_enabled) VALUES (?,?,?,?,?,?,?)')
      .run('conn-on', 'owner', 'data-2', 'Opt-in', 'active', 0, 1);
    assert.deepEqual(certificateExpiryDigestOwnerIds(database), ['owner']);
    database.close();
  });

  register('D11 contas conectadas exigem opt-in ativo e conexão não pausada', () => {
    const accounts = selectEligibleCertificateExpiryAccounts('owner', false, [
      { id: 'enabled', dataUserId: 'data-1', label: 'Conectada', status: 'active', paused: 0, webhookEnabled: 1 },
      { id: 'disabled', dataUserId: 'data-2', label: 'Sem opt-in', status: 'active', paused: 0, webhookEnabled: 0 },
      { id: 'paused', dataUserId: 'data-3', label: 'Pausada', status: 'active', paused: 1, webhookEnabled: 1 },
      { id: 'reauth', dataUserId: 'data-4', label: 'Reautenticação', status: 'reauth_required', paused: 0, webhookEnabled: 1 }
    ]);
    assert.deepEqual(accounts.map(({ key }) => key), ['connection:enabled']);
  });

  register('D12 contas recebem edificações próprias e preservam o destino conectado', async () => {
    const database = dispatchDatabase();
    insertSync(database, 'owner');
    insertSync(database, 'data-1');
    insertSync(database, 'data-2');
    database.prepare('INSERT INTO fenix_connections(id,owner_user_id,data_user_id,label,status,paused,webhook_enabled) VALUES (?,?,?,?,?,?,?)')
      .run('conn-1', 'owner', 'data-1', 'Conta um', 'active', 0, 1);
    database.prepare('INSERT INTO fenix_connections(id,owner_user_id,data_user_id,label,status,paused,webhook_enabled) VALUES (?,?,?,?,?,?,?)')
      .run('conn-2', 'owner', 'data-2', 'Conta dois', 'active', 0, 1);
    const ownerIds = certificateExpiryDigestOwnerIds(database);
    assert.deepEqual(ownerIds, ['owner']);
    insertBuildingAndProcess(database, 'owner', null, 'building-primary', 'Principal', 'process-primary', 'P-PRIMARY');
    insertBuildingAndProcess(database, 'data-1', 'conn-1', 'building-1', 'Edificação um', 'process-1', 'P-1');
    insertBuildingAndProcess(database, 'data-2', 'conn-2', 'building-2', 'Edificação dois', 'process-2', 'P-2');
    const stored = new Map<number, WebhookPayload>();
    const sent: Array<{ sourceConnectionId: string | null; payload: WebhookPayload }> = [];
    let deliveryId = 0;
    const adapters = {
      createDeliveryRecord: (_owner: string, payload: WebhookPayload, sourceConnectionId: string | null) => {
        deliveryId += 1;
        stored.set(deliveryId, payload);
        database.prepare("INSERT INTO webhook_deliveries(id,user_id,source_connection_id,status,attempts,last_attempt_at,last_http_status,last_error) VALUES (?,?,?,'sending',0,NULL,NULL,'')")
          .run(deliveryId, 'owner', sourceConnectionId);
        return deliveryId;
      },
      getDeliveryPayload: (_owner: string, id: number) => stored.get(id),
      deliver: async (_owner: string, _url: string, payload: WebhookPayload, _production: boolean, id: number, sourceConnectionId: string | null) => {
        sent.push({ sourceConnectionId, payload });
        database.prepare("UPDATE webhook_deliveries SET status='delivered',attempts=attempts+1 WHERE id=?").run(id);
      }
    };
    const now = new Date('2027-05-01T11:00:00.000Z');
    await Promise.all(ownerIds.flatMap((ownerUserId) => [
      dispatchDueCertificateExpiryDigests(database, ownerUserId, baseSettings, 'https://example.test/hook', true, now, adapters),
      dispatchDueCertificateExpiryDigests(database, ownerUserId, baseSettings, 'https://example.test/hook', true, now, adapters)
    ]));
    assert.equal(sent.length, 3);
    assert.deepEqual(sent.map((entry) => entry.sourceConnectionId).sort(), [null, 'conn-1', 'conn-2']);
    const protocols = sent.map((entry) => {
      const digest = entry.payload;
      return digest && 'type' in digest && digest.type === 'certificate.expiry.digest'
        ? digest.certificates[0]?.protocol
        : null;
    });
    assert.deepEqual(protocols.sort(), ['P-1', 'P-2', 'P-PRIMARY']);
    assert.equal((database.prepare('SELECT count(*) AS count FROM certificate_expiry_digests').get() as { count: number }).count, 3);
    database.close();
  });

  register('D13 entrega at-least-once com resposta perdida e receiver mock idempotente', () => {
    assert.equal(certificateExpiryRetryDelayMs(1), 250);
    assert.equal(certificateExpiryDeferredRetryDelayMs(1), 15 * 60_000);
    assert.equal(certificateExpiryDeferredRetryDelayMs(2), 30 * 60_000);
    assert.equal(shouldRetryCertificateExpiryDelivery(1, 408, null), true);
    assert.equal(shouldRetryCertificateExpiryDelivery(1, 429, null), true);
    assert.equal(shouldRetryCertificateExpiryDelivery(1, 503, null), true);
    assert.equal(shouldRetryCertificateExpiryDelivery(1, null, 'ETIMEDOUT'), true);
    assert.equal(shouldRetryCertificateExpiryDelivery(1, 400, null), false);
    assert.equal(shouldRetryCertificateExpiryDelivery(4, 503, null), false);
    const retryState = {
      status: 'failed' as const,
      attempts: 1,
      lastAttemptAt: '2027-05-01T11:00:00.000Z',
      httpStatus: 503,
      errorCode: null
    };
    assert.equal(isCertificateExpiryDeliveryRetryDue(retryState, new Date('2027-05-01T11:14:59.999Z')), false);
    assert.equal(isCertificateExpiryDeliveryRetryDue(retryState, new Date('2027-05-01T11:15:00.000Z')), true);
    assert.equal(isCertificateExpiryDeliveryRetryDue({
      ...retryState, status: 'sending', lastAttemptAt: '2027-05-01T11:00:00.000Z', errorCode: null
    }, new Date('2027-05-01T11:15:00.000Z')), true);
    assert.equal(canManuallyRetryCertificateExpiryDelivery('failed', 1, retryState.lastAttemptAt, new Date('2027-05-01T11:14:59.999Z')), false);
    assert.equal(isCertificateExpiryDeliveryRetryDue({ ...retryState, attempts: 4 }, new Date('2027-05-02T00:00:00.000Z')), false);
    assert.equal(canManuallyRetryCertificateExpiryDelivery('failed', 1, retryState.lastAttemptAt, new Date('2027-05-01T11:15:00.000Z')), true);
    assert.equal(canManuallyRetryCertificateExpiryDelivery('failed', 4, retryState.lastAttemptAt, new Date('2027-05-01T11:00:00.001Z')), true);
    assert.equal(canManuallyRetryCertificateExpiryDelivery('failed', 5, retryState.lastAttemptAt, new Date('2027-05-01T11:00:00.001Z')), true);
    assert.equal(canManuallyRetryCertificateExpiryDelivery('sending', 4, retryState.lastAttemptAt, new Date('2027-05-01T11:00:00.001Z')), false);
    assert.equal(canManuallyRetryCertificateExpiryDelivery('delivered', 4, retryState.lastAttemptAt, new Date('2027-05-01T11:00:00.001Z')), false);
    const database = persistenceDatabase();
    let deliveries = 0;
    const input = digestInput();
    const first = prepareCertificateExpiryDigest(database, input, () => ++deliveries);
    const sameWindow = prepareCertificateExpiryDigest(database, input, () => ++deliveries);
    const changedTimeZone = prepareCertificateExpiryDigest(database, { ...input, timeZone: 'America/Sao_Paulo' }, () => ++deliveries);
    assert.ok(first);
    const requestPayload = first.payload;
    const requestHeaders = (payload: typeof requestPayload) => ({
      'Idempotency-Key': certificateExpiryIdempotencyKey(payload.eventId)
    });
    const initialHeaders = requestHeaders(requestPayload);
    const automaticRetryHeaders = requestHeaders(requestPayload);
    const manualResendHeaders = requestHeaders(requestPayload);
    assert.deepEqual(automaticRetryHeaders, initialHeaders);
    assert.deepEqual(manualResendHeaders, initialHeaders);
    const receiverEvents = new Map<string, string>();
    const receiverEffects: string[] = [];
    const receive = (
      payload: typeof requestPayload,
      headers: { 'Idempotency-Key': string },
      loseResponseAfterProcessing = false
    ) => {
      const idempotencyKey = headers['Idempotency-Key'];
      assert.equal(idempotencyKey, certificateExpiryIdempotencyKey(payload.eventId));
      const storedKey = receiverEvents.get(payload.eventId);
      if (storedKey) {
        assert.equal(storedKey, idempotencyKey);
      } else {
        receiverEvents.set(payload.eventId, idempotencyKey);
        receiverEffects.push(payload.eventId);
      }
      if (loseResponseAfterProcessing) throw new Error('response lost after processing');
      return storedKey ? 'duplicate' as const : 'applied' as const;
    };
    assert.throws(() => receive(requestPayload, initialHeaders, true), /response lost after processing/);
    assert.equal(receive(requestPayload, automaticRetryHeaders), 'duplicate');
    assert.equal(receive(requestPayload, manualResendHeaders), 'duplicate');
    assert.equal(receiverEvents.size, 1);
    assert.deepEqual(receiverEffects, [requestPayload.eventId]);
    assert.equal(sameWindow, null);
    assert.equal(changedTimeZone, null);
    assert.equal(deliveries, 1);
    assert.equal((database.prepare('SELECT count(*) AS count FROM certificate_expiry_digests').get() as { count: number }).count, 1);
    database.close();
  });

  register('D14 nova validade oficial após renovação cria um novo item', () => {
    const database = persistenceDatabase();
    const first = prepareCertificateExpiryDigest(database, digestInput(), () => 1);
    const renewed = prepareCertificateExpiryDigest(database, digestInput({
      localDate: '2027-05-10',
      validUntil: '2027-06-09'
    }), () => 2);
    assert.ok(first);
    assert.ok(renewed);
    assert.equal(first.payload.certificates[0]?.validUntil, '2027-05-31');
    assert.equal(renewed.payload.certificates[0]?.validUntil, '2027-06-09');
    database.close();
  });

  register('D15 payload identifica cada edificação e omite endereço e dados sensíveis', () => {
    const rows = [
      processFixture({ id: 'process-a', protocol: 'PROTO-A', buildingId: 'building-a', buildingName: 'Edificação A', address: 'Endereço Completo Sentinela 987' }),
      processFixture({ id: 'process-b', protocol: 'PROTO-B', buildingId: 'building-b', buildingName: 'Edificação B', address: 'Outro Endereço Sentinela 654' })
    ];
    const items = buildCertificateExpiryItems(rows, baseSettings, '2027-05-01');
    const database = persistenceDatabase();
    const result = prepareCertificateExpiryDigest(database, { ...digestInput(), items }, () => 7);
    assert.ok(result);
    assert.deepEqual(result.payload.certificates.map(({ buildingId, buildingName, protocol }) => ({ buildingId, buildingName, protocol })), [
      { buildingId: 'building-a', buildingName: 'Edificação A', protocol: 'PROTO-A' },
      { buildingId: 'building-b', buildingName: 'Edificação B', protocol: 'PROTO-B' }
    ]);
    const logSummary = certificateExpiryDeliveryLogSummary(result.payload);
    assert.equal(logSummary.event, 'certificate.expiry.digest');
    assert.equal(logSummary.buildingName, result.payload.account.label);
    assert.equal(logSummary.protocol, '2 certificado(s)');
    assert.doesNotMatch(JSON.stringify(logSummary), /Endereço Completo Sentinela|Outro Endereço Sentinela|address|email|cpf|cookie|token|base64|pdf/i);
    assert.doesNotMatch(JSON.stringify(result.payload), /Endereço Completo Sentinela|Outro Endereço Sentinela|address|email|cpf|cookie|token|base64|pdf/i);
    database.close();
  });

  register('D16 sincronização falha bloqueia digest e erro do webhook fica sanitizado', async () => {
    const rejected = sanitizeWebhookFailure(new Error('Webhook retornou HTTP 503.'));
    assert.deepEqual(rejected, {
      httpStatus: 503,
      errorCode: null,
      safeError: 'Webhook retornou HTTP 503.'
    });
    const responseBody = 'Resposta bruta sintética com cpf, cookie e token';
    const sanitized = sanitizeWebhookFailure(Object.assign(new Error('Falha inesperada.'), { responseBody }));
    assert.deepEqual(sanitized, {
      httpStatus: null,
      errorCode: null,
      safeError: 'Falha de entrega do webhook.'
    });
    assert.doesNotMatch(JSON.stringify(sanitized), /Resposta bruta sintética|cpf|cookie|token/i);
    assert.equal(shouldRetryCertificateExpiryDelivery(1, rejected.httpStatus, rejected.errorCode), true);
    assert.equal(shouldRetryCertificateExpiryDelivery(4, rejected.httpStatus, rejected.errorCode), false);
    const database = dispatchDatabase();
    insertSync(database, 'owner', 'error');
    insertBuildingAndProcess(database, 'owner', null, 'building-1', 'Edificação', 'process-1', 'P-1');
    let deliveries = 0;
    const adapters = {
      createDeliveryRecord: () => { deliveries += 1; return deliveries; },
      getDeliveryPayload: () => undefined,
      deliver: async () => { deliveries += 1; }
    };
    await dispatchDueCertificateExpiryDigests(
      database,
      'owner',
      baseSettings,
      'https://example.test/hook',
      true,
      new Date('2027-05-01T11:00:00.000Z'),
      adapters
    );
    assert.equal(deliveries, 0);
    assert.equal((database.prepare('SELECT count(*) AS count FROM certificate_expiry_digests').get() as { count: number }).count, 0);
    database.close();
  });

  register('D17 rótulo livre de conta conectada não aparece no payload nem no resumo de logs', () => {
    const rawLabel = 'Dona Maria <maria.silva@example.test>';
    const connectedAccount = selectEligibleCertificateExpiryAccounts('owner', false, [{
      id: 'connection-17',
      dataUserId: 'connected-owner',
      label: rawLabel,
      status: 'active',
      paused: 0,
      webhookEnabled: 1
    }])[0];
    assert.ok(connectedAccount);
    const database = persistenceDatabase();
    const result = prepareCertificateExpiryDigest(database, {
      ...digestInput(),
      account: connectedAccount
    }, () => 17);
    assert.ok(result);
    assert.deepEqual(result.payload.account, {
      reference: 'connection:connection-17',
      label: 'Conta conectada'
    });
    const logSummary = certificateExpiryDeliveryLogSummary(result.payload);
    assert.equal(JSON.stringify({ payload: result.payload, logSummary }).includes(rawLabel), false);
    database.close();
  });
}
