import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import Database from 'better-sqlite3';
import express from 'express';
import { validateWebhookUrl } from '../../webhook.js';
import { migrate } from '../../core/migrations.js';
import { seal } from '../../core/crypto.js';
import { errorHandler } from '../../core/errors.js';
import { createRouter } from './controller.js';
import { createRepository, DIGEST_EVENT } from './repository.js';
import {
  buildItems, certificateType, classifyFailure, createService, daysBetween, isDigestDue, isRetryDue, localDateTimeAt, parseSettings,
  scheduledRetryDelayMs, settingsFromStored, type CertificateExpirySettings
} from './service.js';

const LABEL_SENTINEL = 'Cliente Sigiloso Ltda';
const ADDRESS_SENTINEL = 'Rua Endereco Secreto 99';
const BAHIA: CertificateExpirySettings = { days: [30], time: '08:00', timeZone: 'America/Bahia', includePrimary: true };
const NOW = new Date('2027-05-01T11:00:00.000Z');
const minutes = (value: number) => value * 60_000;

function processPayload(validUntil: string | null, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ fenixMeta: validUntil === null ? {} : { dataValidade: validUntil }, ...extra });
}

function setup(settings: Partial<CertificateExpirySettings> = {}) {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  migrate(db);
  const repo = createRepository(db);
  const calls: Array<{ url: string; payload: Record<string, any>; key: string }> = [];
  const sleeps: number[] = [];
  const behavior: { failures: Array<Error | null> } = { failures: [] };
  const fenixCalls: string[] = [];
  const warns: Array<{ message: string; meta: unknown }> = [];
  const logs: Array<{ message: string; meta: unknown }> = [];
  const fenix: { data: Record<string, unknown> | null; error: Error | null } = { data: null, error: null };
  const odooPartner: { value: { id: number | null; name: string | null } | null; error: Error | null } = { value: null, error: null };
  const deps = {
    fetchClientData: async (_dataUserId: string, building: { id: string }) => {
      fenixCalls.push(building.id);
      if (fenix.error) throw fenix.error;
      return fenix.data;
    },
    fetchOdooPartner: async () => {
      if (odooPartner.error) throw odooPartner.error;
      return odooPartner.value;
    },
    warn: (message: string, meta: unknown) => { warns.push({ message, meta }); },
    info: (message: string, meta: unknown) => { logs.push({ message, meta }); },
    send: async (url: string, payload: object, key: string) => {
      calls.push({ url, payload: payload as Record<string, any>, key });
      const failure = behavior.failures.shift();
      if (failure) throw failure;
    },
    validateUrl: (url: string) => validateWebhookUrl(url, true),
    sleep: async (ms: number) => { sleeps.push(ms); }
  };
  const service = createService(repo, deps);
  const restart = () => createService(repo, deps);
  const iso = new Date().toISOString();
  db.prepare("INSERT INTO users (id,name,created_at) VALUES ('owner','Empresa',?)").run(iso);
  db.prepare("INSERT INTO settings (key,value_ciphertext,updated_at) VALUES ('notifications_webhook_url',?,?)").run(seal('https://hooks.example.com/n8n'), iso);
  repo.saveSettingsJson(JSON.stringify({ ...BAHIA, ...settings }));
  const addSync = (userId: string, status = 'success') =>
    db.prepare('INSERT INTO sync_runs (user_id,started_at,completed_at,status,message) VALUES (?,?,?,?,?)').run(userId, iso, iso, status, '');
  const addCertificate = (userId: string, connectionId: string | null, suffix: string, validUntil: string | null, type = 'AVCB', buildingPayload = '{}', buildingSuffix = suffix) => {
    if (buildingSuffix === suffix) db.prepare('INSERT INTO buildings (id,user_id,source_connection_id,reference,address,payload,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(`b-${suffix}`, userId, connectionId, `Edificio ${suffix}`, ADDRESS_SENTINEL, buildingPayload, iso);
    db.prepare('INSERT INTO processes (id,user_id,source_connection_id,building_id,protocol,type,updated_at,payload) VALUES (?,?,?,?,?,?,?,?)')
      .run(`p-${suffix}`, userId, connectionId, `b-${buildingSuffix}`, `2027/${suffix}`, type, iso, processPayload(validUntil, { documents: ['segredo.pdf'], address: ADDRESS_SENTINEL }));
  };
  const addConnection = (id: string, flags: { status?: string; paused?: number; webhook?: number; expiry?: number } = {}) => {
    db.prepare("INSERT INTO users (id,name,created_at) VALUES (?,?,?)").run(`data-${id}`, 'Dados', iso);
    db.prepare(`INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,status,paused,webhook_enabled,certificate_expiry_enabled,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(id, 'owner', `data-${id}`, `f-${id}`, LABEL_SENTINEL, flags.status ?? 'active', flags.paused ?? 0, flags.webhook ?? 0, flags.expiry ?? 1, iso, iso);
    return `data-${id}`;
  };
  const deliveries = () => db.prepare('SELECT * FROM webhook_deliveries ORDER BY id').all() as Array<Record<string, any>>;
  const digestState = () => db.prepare('SELECT * FROM certificate_expiry_digests ORDER BY id').all() as Array<Record<string, any>>;
  return { db, repo, service, restart, fenixCalls, warns, logs, fenix, odooPartner, calls, sleeps, behavior, addSync, addCertificate, addConnection, deliveries, digestState };
}

const httpError = (status: number) => new Error(`Webhook retornou HTTP ${status}.`);
const networkError = (code: string) => Object.assign(new Error('raw network detail'), { code });

test('settings: defaults, validation and ordering rules', () => {
  assert.deepEqual(settingsFromStored(undefined), { days: [30], time: '08:00', timeZone: 'America/Bahia', includePrimary: false });
  assert.deepEqual(parseSettings({ days: [], time: '23:59', timeZone: 'UTC', includePrimary: true }).days, []);
  assert.deepEqual(parseSettings({ ...BAHIA, days: [7, 30, 90] }).days, [7, 30, 90]);
  const bad = (patch: object) => assert.throws(() => parseSettings({ ...BAHIA, ...patch }), { name: 'HttpError', status: 400 });
  bad({ days: [30, 7] });
  bad({ days: [30, 30] });
  bad({ days: [0] });
  bad({ days: [1.5] });
  bad({ days: Array.from({ length: 21 }, (_, index) => index + 1) });
  bad({ time: '8:00' });
  bad({ time: '24:00' });
  bad({ timeZone: 'Mars/Base' });
  bad({ includePrimary: 'yes' });
  assert.throws(() => parseSettings(null), { status: 400 });
  assert.equal(settingsFromStored('{broken').days[0], 30);
});

test('daily checks log a count per account and local date, including zero, without personal data', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  const dataUserId = ctx.addConnection('private-connection');
  ctx.addSync(dataUserId);
  ctx.addCertificate(dataUserId, 'private-connection', '2', '2027-05-30');

  await ctx.service.tick(NOW);

  assert.deepEqual(ctx.logs.map(({ meta }) => meta), [
    { localDate: '2027-05-01', count: 1 },
    { localDate: '2027-05-01', count: 0 }
  ]);
  assert.doesNotMatch(JSON.stringify(ctx.logs), /private-connection|Cliente Sigiloso|Rua Endereco Secreto|2027\/2/);
  assert.equal(ctx.digestState().length, 2);
  assert.equal(ctx.repo.getLastCheck('owner')!.localDate, '2027-05-01');
  assert.equal(ctx.repo.getLastCheck('owner')!.checkedAt, NOW.toISOString());

  await ctx.service.tick(NOW);
  assert.equal(ctx.logs.length, 2);

  const nextDay = new Date('2027-05-02T12:00:00.000Z');
  await ctx.service.tick(nextDay);
  assert.equal(ctx.logs.length, 4);
  assert.equal(ctx.repo.getLastCheck('owner')!.localDate, '2027-05-02');
  assert.equal(ctx.repo.getLastCheck('owner')!.checkedAt, nextDay.toISOString());
});

test('last check is isolated by authenticated owner', () => {
  const ctx = setup();
  const iso = '2027-05-01T11:00:00.000Z';
  ctx.db.prepare("INSERT INTO users (id,name,created_at) VALUES ('other-owner','Outra empresa',?)").run(iso);
  ctx.db.prepare('INSERT INTO certificate_expiry_digests (owner_user_id,account_key,local_date,time_zone,created_at) VALUES (?,?,?,?,?)')
    .run('owner', 'primary', '2027-05-01', 'America/Bahia', iso);
  ctx.db.prepare('INSERT INTO certificate_expiry_digests (owner_user_id,account_key,local_date,time_zone,created_at) VALUES (?,?,?,?,?)')
    .run('other-owner', 'primary', '2027-05-02', 'America/Bahia', '2027-05-02T11:00:00.000Z');

  assert.equal(ctx.service.getLastCheck('owner')?.localDate, '2027-05-01');
  assert.equal(ctx.service.getLastCheck('other-owner')?.localDate, '2027-05-02');
  assert.equal(ctx.service.getLastCheck('missing-owner'), null);
});

test('threshold selection uses civil dates in America/Bahia', () => {
  const rows = [
    { processId: 'p1', protocol: 'A', type: 'AVCB', payload: processPayload('2027-05-31'), buildingId: 'b1', buildingName: 'B1' },
    { processId: 'p2', protocol: 'B', type: 'CLCB', payload: processPayload('2027-05-30'), buildingId: 'b2', buildingName: 'B2' },
    { processId: 'p3', protocol: 'C', type: 'AVCB', payload: processPayload(null), buildingId: 'b3', buildingName: 'B3' },
    { processId: 'p4', protocol: 'D', type: 'AVCB', payload: processPayload('2027-02-30'), buildingId: 'b4', buildingName: 'B4' },
    { processId: 'p5', protocol: 'E', type: 'Projeto técnico', payload: processPayload('2027-05-31'), buildingId: 'b5', buildingName: 'B5' }
  ];
  const lateEvening = localDateTimeAt(new Date('2027-05-02T01:30:00.000Z'), 'America/Bahia');
  assert.equal(lateEvening.localDate, '2027-05-01');
  const items = buildItems(rows, BAHIA, lateEvening.localDate);
  assert.deepEqual(items.map((item) => [item.protocol, item.certificateType, item.daysRemaining, item.thresholdDays]), [['A', 'AVCB', 30, 30]]);
  assert.equal(buildItems(rows, BAHIA, '2027-05-02').length, 0);
  assert.deepEqual(buildItems(rows, { ...BAHIA, days: [29, 30] }, '2027-05-01').map((item) => item.protocol), ['B', 'A']);
});

test('certificateType recognizes Fênix PTSAVCB and PTSCLCB labels', () => {
  assert.equal(certificateType('Solicitação · PTSAVCB - Análise', 'ptsavcb-analise'), 'AVCB');
  assert.equal(certificateType('Projeto técnico · PTSCLCB - Reanálise', 'ptsclcb-reanalise'), 'CLCB');
  assert.equal(certificateType('PTSAVCBPTOTEP'), 'AVCB');
  assert.equal(certificateType('PTSCLCB1'), 'CLCB');
  assert.equal(certificateType('Solicitação · Vistoria', 'vistoria'), null);
  assert.equal(certificateType('PTSAVCB e PTSCLCB'), null);
});

test('buildItems accepts real Fênix PTSAVCB and PTSCLCB rows', () => {
  const rows = [
    { processId: 'p1', protocol: 'A', type: 'Solicitação · PTSCLCB - Análise', payload: processPayload('2027-05-31'), buildingId: 'b1', buildingName: 'B1' },
    { processId: 'p2', protocol: 'B', type: 'Projeto técnico · PTSAVCB - Reanálise', payload: processPayload('2027-05-31'), buildingId: 'b2', buildingName: 'B2' },
    { processId: 'p3', protocol: 'C', type: 'Solicitação · Vistoria', payload: processPayload('2027-05-31'), buildingId: 'b3', buildingName: 'B3' }
  ];
  const items = buildItems(rows, BAHIA, '2027-05-01');
  assert.deepEqual(items.map((item) => [item.protocol, item.certificateType]), [['B', 'AVCB'], ['A', 'CLCB']]);
});

test('threshold selection stays exact across DST changes (America/New_York and America/Sao_Paulo)', () => {
  const beforeSpringForward = localDateTimeAt(new Date('2027-03-13T17:00:00.000Z'), 'America/New_York');
  const afterSpringForward = localDateTimeAt(new Date('2027-03-14T16:00:00.000Z'), 'America/New_York');
  assert.equal(beforeSpringForward.localDate, '2027-03-13');
  assert.equal(afterSpringForward.localDate, '2027-03-14');
  assert.equal(daysBetween('2027-03-13', '2027-03-15'), 2);
  const row = { processId: 'p', protocol: 'X', type: 'AVCB', payload: processPayload('2027-03-15'), buildingId: 'b', buildingName: 'B' };
  const settings = { ...BAHIA, days: [2], timeZone: 'America/New_York' };
  assert.equal(buildItems([row], settings, beforeSpringForward.localDate).length, 1);
  assert.equal(buildItems([row], settings, afterSpringForward.localDate).length, 0);
  assert.equal(buildItems([{ ...row, payload: processPayload('2027-03-16') }], settings, afterSpringForward.localDate).length, 1);

  const saoPauloGap = { ...BAHIA, timeZone: 'America/Sao_Paulo', time: '00:30' };
  assert.equal(localDateTimeAt(new Date('2018-11-04T02:59:00.000Z'), 'America/Sao_Paulo').localDate, '2018-11-03');
  const firstValid = localDateTimeAt(new Date('2018-11-04T03:00:00.000Z'), 'America/Sao_Paulo');
  assert.deepEqual([firstValid.localDate, firstValid.minutesOfDay], ['2018-11-04', 60]);
  assert.equal(isDigestDue(new Date('2018-11-04T03:00:00.000Z'), saoPauloGap), true);
});

test('digest is due only from the configured local time on', () => {
  assert.equal(isDigestDue(new Date('2027-05-01T10:59:00.000Z'), BAHIA), false);
  assert.equal(isDigestDue(new Date('2027-05-01T11:00:00.000Z'), BAHIA), true);
  assert.equal(isDigestDue(new Date('2027-05-01T23:00:00.000Z'), BAHIA), true);
});

test('tick sends one digest per account and day, then stays idempotent across ticks and restarts', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.addCertificate('owner', null, '2', '2027-06-30', 'CLCB');
  await ctx.service.tick(new Date('2027-05-01T10:59:00.000Z'));
  assert.equal(ctx.calls.length, 0);
  await ctx.service.tick(NOW);
  await ctx.service.tick(new Date(NOW.getTime() + minutes(1)));
  await ctx.restart().tick(new Date(NOW.getTime() + minutes(5)));
  assert.equal(ctx.calls.length, 1);
  const { payload, key, url } = ctx.calls[0]!;
  assert.equal(url, 'https://hooks.example.com/n8n');
  assert.equal(key, `fenix-certificate-expiry:${payload.eventId}`);
  assert.equal(payload.event, 'certificate.expiry.digest');
  assert.deepEqual(payload.account, { reference: 'primary', label: 'Conta principal' });
  assert.equal(payload.localDate, '2027-05-01');
  assert.deepEqual(payload.certificates, [{
    buildingId: 'b-1', buildingName: 'Edificio 1', protocol: '2027/1', certificateType: 'AVCB', validUntil: '2027-05-31', daysRemaining: 30, thresholdDays: 30,
    address: { street: null, number: null, complement: null, district: null, city: null, state: null, zipCode: null },
    owner: null, usageResponsible: null, usageResponsibleSameAsOwner: null, odoo: null
  }]);
  assert.equal(ctx.deliveries().length, 1);
  assert.equal(ctx.deliveries()[0]!.status, 'delivered');
  assert.equal(ctx.deliveries()[0]!.event_id, payload.eventId);
  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes(ADDRESS_SENTINEL) && !serialized.includes('segredo.pdf'));
  await ctx.service.tick(new Date('2027-05-02T11:00:00.000Z'));
  assert.equal(ctx.calls.length, 1);
});

test('a duplicated local hour at the DST end produces a single send', async () => {
  const ctx = setup({ timeZone: 'America/New_York', time: '01:30', days: [10] });
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-11-17');
  await ctx.service.tick(new Date('2027-11-07T05:30:00.000Z'));
  await ctx.service.tick(new Date('2027-11-07T06:30:00.000Z'));
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.digestState().length, 1);
});

test('a nonexistent local time sends at the first valid minute after the gap', async () => {
  const ctx = setup({ timeZone: 'America/New_York', time: '02:30', days: [10] });
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-03-24');
  await ctx.service.tick(new Date('2027-03-14T06:59:00.000Z'));
  assert.equal(ctx.calls.length, 0);
  await ctx.service.tick(new Date('2027-03-14T07:00:00.000Z'));
  assert.equal(ctx.calls.length, 1);
});

test('opt-in filtering: primary off by default, only active unpaused opted-in connections, label never leaks', async () => {
  const ctx = setup({ includePrimary: false });
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, 'primary', '2027-05-31');
  const included = ctx.addConnection('ok');
  const paused = ctx.addConnection('paused', { paused: 1 });
  const expired = ctx.addConnection('expired', { status: 'reauth_required' });
  const optedOut = ctx.addConnection('off', { expiry: 0 });
  const webhookOnly = ctx.addConnection('webhook-only', { webhook: 1, expiry: 0 });
  for (const [suffix, user, id] of [['ok', included, 'ok'], ['paused', paused, 'paused'], ['expired', expired, 'expired'], ['off', optedOut, 'off'], ['wo', webhookOnly, 'webhook-only']] as const) {
    ctx.addSync(user);
    ctx.addCertificate(user, id, suffix, '2027-05-31');
  }
  await ctx.service.tick(NOW);
  assert.equal(ctx.calls.length, 1);
  assert.deepEqual(ctx.calls[0]!.payload.account, { reference: 'connection:ok', label: 'Conta conectada' });
  const everything = JSON.stringify([ctx.calls, ctx.deliveries().map(({ payload_ciphertext, ...row }) => row), ctx.digestState()]);
  assert.ok(!everything.includes(LABEL_SENTINEL));
  ctx.repo.saveSettingsJson(JSON.stringify({ ...BAHIA, includePrimary: true }));
  await ctx.service.tick(new Date(NOW.getTime() + minutes(1)));
  assert.deepEqual(ctx.calls.map((call) => call.payload.account.reference).sort(), ['connection:ok', 'primary']);
});

test('accounts without a successful last sync wait for it, and empty digests are recorded without sending', async () => {
  const ctx = setup();
  ctx.addSync('owner', 'error');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  await ctx.service.tick(NOW);
  assert.equal(ctx.calls.length, 0);
  ctx.addSync('owner', 'success');
  await ctx.service.tick(new Date(NOW.getTime() + minutes(1)));
  assert.equal(ctx.calls.length, 1);

  const empty = setup();
  empty.addSync('owner');
  empty.addCertificate('owner', null, '1', '2027-07-31');
  empty.addCertificate('owner', null, '2', null);
  await empty.service.tick(NOW);
  assert.equal(empty.calls.length, 0);
  assert.equal(empty.deliveries().length, 0);
  assert.equal(empty.digestState().length, 1);
  assert.equal(empty.logs.length, 1);
  assert.deepEqual(empty.logs[0]!.meta, { localDate: '2027-05-01', count: 0 });

  const disabled = setup({ days: [] });
  disabled.addSync('owner');
  disabled.addCertificate('owner', null, '1', '2027-05-31');
  await disabled.service.tick(NOW);
  assert.equal(disabled.calls.length, 0);
});

test('the same certificate and threshold is never announced twice, even if the time zone changes', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  await ctx.service.tick(NOW);
  ctx.repo.saveSettingsJson(JSON.stringify({ ...BAHIA, timeZone: 'America/Sao_Paulo', time: '00:00' }));
  await ctx.service.tick(new Date('2027-05-01T12:00:00.000Z'));
  assert.equal(ctx.calls.length, 1);
});

test('transient failures retry once after 250ms, then on a 30min and 60min schedule, capped at 4 automatic attempts', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.behavior.failures = [httpError(503), networkError('ETIMEDOUT'), httpError(429), httpError(500), httpError(500)];
  await ctx.service.tick(NOW);
  assert.equal(ctx.calls.length, 2);
  assert.deepEqual(ctx.sleeps, [250]);
  assert.equal(ctx.digestState()[0]!.automatic_attempts, 2);
  await ctx.service.tick(new Date(NOW.getTime() + minutes(29)));
  assert.equal(ctx.calls.length, 2);
  await ctx.service.tick(new Date(NOW.getTime() + minutes(30)));
  assert.equal(ctx.calls.length, 3);
  await ctx.service.tick(new Date(NOW.getTime() + minutes(89)));
  assert.equal(ctx.calls.length, 3);
  await ctx.service.tick(new Date(NOW.getTime() + minutes(90)));
  assert.equal(ctx.calls.length, 4);
  assert.deepEqual(ctx.sleeps, [250]);
  await ctx.service.tick(new Date(NOW.getTime() + minutes(900)));
  assert.equal(ctx.calls.length, 4);
  const row = ctx.deliveries()[0]!;
  assert.equal(row.status, 'failed');
  assert.equal(row.attempts, 4);
  assert.equal(new Set(ctx.calls.map((call) => call.key)).size, 1);
  assert.equal(new Set(ctx.calls.map((call) => call.payload.eventId)).size, 1);
});

test('the immediate retry can recover the delivery and keeps the same key', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.behavior.failures = [networkError('ECONNRESET')];
  await ctx.service.tick(NOW);
  assert.equal(ctx.calls.length, 2);
  assert.equal(ctx.calls[0]!.key, ctx.calls[1]!.key);
  assert.equal(ctx.deliveries()[0]!.status, 'delivered');
});

test('non-transient failures are not retried automatically and store no raw detail', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.behavior.failures = [httpError(400)];
  await ctx.service.tick(NOW);
  await ctx.service.tick(new Date(NOW.getTime() + minutes(600)));
  assert.equal(ctx.calls.length, 1);
  assert.deepEqual(ctx.sleeps, []);
  assert.equal(ctx.deliveries()[0]!.status, 'failed');
  assert.equal(ctx.deliveries()[0]!.last_error, 'Webhook retornou HTTP 400.');
  assert.deepEqual(classifyFailure(new Error('<html>body secret</html>')), { httpStatus: null, safeError: 'Falha de entrega do webhook.' });
  assert.deepEqual(classifyFailure(networkError('ECONNREFUSED')), { httpStatus: null, safeError: 'Falha de rede no webhook (ECONNREFUSED).' });
});

test('retry delays grow 30min, 30min, 60min... and are capped at 6h', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map((attempts) => scheduledRetryDelayMs(attempts) / 60_000), [30, 30, 60, 120, 240, 360, 360, 360, 360]);
  const base = { id: 1, event: DIGEST_EVENT, attempts: 2, lastAttemptAt: NOW.toISOString(), lastHttpStatus: 503, lastError: '', automaticAttempts: 2 } as const;
  assert.equal(isRetryDue({ ...base, status: 'failed' }, new Date(NOW.getTime() + minutes(30)), false), true);
  assert.equal(isRetryDue({ ...base, status: 'failed' }, new Date(NOW.getTime() + minutes(30)), true), false);
  assert.equal(isRetryDue({ ...base, status: 'failed', automaticAttempts: 4 }, new Date(NOW.getTime() + minutes(900)), false), false);
  assert.equal(isRetryDue({ ...base, status: 'delivered' }, new Date(NOW.getTime() + minutes(900)), false), false);
  assert.equal(isRetryDue({ ...base, status: 'failed', lastHttpStatus: 404 }, new Date(NOW.getTime() + minutes(900)), false), false);
});

test('a digest left in sending state by a crash is resumed once after restart with the same event', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  const created = ctx.repo.createDigest({
    ownerUserId: 'owner', account: { key: 'primary', dataUserId: 'owner', connectionId: null }, localDate: '2027-05-01', timeZone: 'America/Bahia',
    occurredAt: NOW.toISOString(), items: buildItems(ctx.repo.listCertificateRows({ key: 'primary', dataUserId: 'owner', connectionId: null }), BAHIA, '2027-05-01'),
    buildPayload: () => ({ eventId: 'evt-crash', title: 't', message: 'm', accountLabel: 'Conta principal', payload: { eventId: 'evt-crash', event: DIGEST_EVENT } })
  });
  assert.ok(created);
  await ctx.restart().tick(NOW);
  await ctx.restart().tick(new Date(NOW.getTime() + minutes(1)));
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.calls[0]!.key, 'fenix-certificate-expiry:evt-crash');
});

test('manual resend: only failed records, same event and key, automatic count untouched', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.behavior.failures = [httpError(400)];
  await ctx.service.tick(NOW);
  const id = ctx.deliveries()[0]!.id as number;
  const before = ctx.digestState()[0]!.automatic_attempts;
  ctx.behavior.failures = [httpError(502)];
  const failed = await ctx.service.resend('owner', id);
  assert.equal(failed.delivered, false);
  assert.equal(ctx.digestState()[0]!.automatic_attempts, before);
  const result = await ctx.service.resend('owner', id);
  assert.equal(result.delivered, true);
  assert.equal(ctx.calls.length, 3);
  assert.equal(new Set(ctx.calls.map((call) => call.key)).size, 1);
  assert.equal(ctx.digestState()[0]!.automatic_attempts, before);
  assert.equal(ctx.deliveries()[0]!.attempts, 3);
  await assert.rejects(ctx.service.resend('owner', id), { status: 409 });
  ctx.db.prepare("UPDATE webhook_deliveries SET status='sending' WHERE id=?").run(id);
  await assert.rejects(ctx.service.resend('owner', id), { status: 409 });
  await assert.rejects(ctx.service.resend('owner', 9999), { status: 404 });
  await assert.rejects(ctx.service.resend('someone-else', id), { status: 404 });
  ctx.db.prepare("INSERT INTO webhook_deliveries (user_id,event_id,event,payload_ciphertext,status,created_at) VALUES ('owner','x','process.updated',?, 'failed',?)").run(seal('{}'), NOW.toISOString());
  const other = (ctx.db.prepare('SELECT max(id) AS id FROM webhook_deliveries').get() as { id: number }).id;
  await assert.rejects(ctx.service.resend('owner', other), { status: 404 });
});

test('HTTP routes: settings round trip, validation, demo block and resend', async (t) => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.behavior.failures = [httpError(400)];
  await ctx.service.tick(NOW);
  const deliveryId = ctx.deliveries()[0]!.id as number;
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { res.locals.user = { id: 'owner', demo: req.headers['x-demo'] === '1' ? 1 : 0 }; next(); });
  app.use('/api', createRouter(ctx.service));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const json = { 'Content-Type': 'application/json' };

  const initial = await fetch(`${base}/settings/certificate-expiry`);
  assert.equal(initial.status, 200);
  assert.deepEqual(await initial.json(), { settings: { ...BAHIA }, lastCheck: { localDate: '2027-05-01', timeZone: 'America/Bahia', checkedAt: NOW.toISOString() } });

  const next = { days: [15, 30], time: '09:15', timeZone: 'America/Sao_Paulo', includePrimary: false };
  const saved = await fetch(`${base}/settings/certificate-expiry`, { method: 'PUT', headers: json, body: JSON.stringify({ settings: next }) });
  assert.equal(saved.status, 200);
  assert.deepEqual(await (await fetch(`${base}/settings/certificate-expiry`)).json(), { settings: next, lastCheck: { localDate: '2027-05-01', timeZone: 'America/Bahia', checkedAt: NOW.toISOString() } });

  const invalid = await fetch(`${base}/settings/certificate-expiry`, { method: 'PUT', headers: json, body: JSON.stringify({ settings: { ...next, days: [30, 15] } }) });
  assert.equal(invalid.status, 400);
  assert.match(((await invalid.json()) as { error: string }).error, /Ordene/);

  assert.equal((await fetch(`${base}/settings/certificate-expiry`, { method: 'PUT', headers: { ...json, 'x-demo': '1' }, body: JSON.stringify({ settings: next }) })).status, 403);
  assert.equal((await fetch(`${base}/certificate-expiry/deliveries/abc/resend`, { method: 'POST' })).status, 400);
  assert.equal((await fetch(`${base}/certificate-expiry/deliveries/9999/resend`, { method: 'POST' })).status, 404);

  const resent = await fetch(`${base}/certificate-expiry/deliveries/${deliveryId}/resend`, { method: 'POST' });
  assert.equal(resent.status, 200);
  assert.equal(((await resent.json()) as { delivered: boolean }).delivered, true);
  assert.equal((await fetch(`${base}/certificate-expiry/deliveries/${deliveryId}/resend`, { method: 'POST' })).status, 409);
});

test('dedicated webhook: used when set, main otherwise, never returned, same URL rules', async (t) => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { res.locals.user = { id: 'owner', demo: req.headers['x-demo'] === '1' ? 1 : 0 }; next(); });
  app.use('/api', createRouter(ctx.service));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => { server.close(); });
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/settings/certificate-expiry/webhook`;
  const json = { 'Content-Type': 'application/json' };
  const dedicated = 'https://8.8.8.8/hook-dedicado';
  const put = (url: unknown, headers: Record<string, string> = {}) => fetch(base, { method: 'PUT', headers: { ...json, ...headers }, body: JSON.stringify({ url }) });

  assert.deepEqual(await (await fetch(base)).json(), { configured: false });
  for (const bad of ['', 'nao-e-url', 'http://8.8.8.8/x', 'https://127.0.0.1/x', 'https://localhost/x', 'https://user:pw@8.8.8.8/x', `https://8.8.8.8/${'a'.repeat(2100)}`]) {
    assert.equal((await put(bad)).status, 400, bad.slice(0, 40));
  }
  assert.equal((await put(dedicated, { 'x-demo': '1' })).status, 403);
  assert.equal((await fetch(base, { method: 'DELETE', headers: { 'x-demo': '1' } })).status, 403);
  assert.equal((await fetch(`${base}/test`, { method: 'POST', headers: { 'x-demo': '1' } })).status, 403);
  assert.deepEqual(await (await fetch(base)).json(), { configured: false });

  assert.equal((await put(dedicated)).status, 200);
  const status = await fetch(base);
  const body = await status.text();
  assert.deepEqual(JSON.parse(body), { configured: true });
  assert.ok(!body.includes('8.8.8.8'));
  assert.ok(!JSON.stringify(ctx.db.prepare('SELECT * FROM settings').all()).includes('8.8.8.8'));

  await ctx.service.tick(NOW);
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.calls[0]!.url, dedicated);
  assert.equal(ctx.deliveries().length, 1);

  const digestsBefore = ctx.digestState().length;
  const deliveriesBefore = ctx.deliveries().length;
  const attemptsBefore = ctx.deliveries()[0]!.attempts;
  const tested = await fetch(`${base}/test`, { method: 'POST' });
  assert.equal(tested.status, 200);
  assert.equal(ctx.calls.length, 2);
  assert.equal(ctx.calls[1]!.url, dedicated);
  assert.equal(ctx.calls[1]!.payload.test, true);
  assert.equal(ctx.calls[1]!.payload.event, DIGEST_EVENT);
  assert.ok(!JSON.stringify(ctx.calls[1]!.payload).includes('Edificio'));
  assert.equal(ctx.digestState().length, digestsBefore);
  assert.equal(ctx.deliveries().length, deliveriesBefore);
  assert.equal(ctx.deliveries()[0]!.attempts, attemptsBefore);
  assert.equal(ctx.db.prepare('SELECT automatic_attempts AS n FROM certificate_expiry_digests').pluck().get(), 1);

  ctx.behavior.failures = [httpError(400)];
  const failed = await fetch(`${base}/test`, { method: 'POST' });
  assert.equal(failed.status, 502);
  assert.equal(((await failed.json()) as { error: string }).error, 'Webhook retornou HTTP 400.');
  assert.equal(ctx.deliveries().length, deliveriesBefore);

  assert.equal((await fetch(base, { method: 'DELETE' })).status, 200);
  assert.deepEqual(await (await fetch(base)).json(), { configured: false });
  await fetch(`${base}/test`, { method: 'POST' });
  assert.equal(ctx.calls.at(-1)!.url, 'https://hooks.example.com/n8n');
});

test('dedicated webhook: pending retries and manual resends use the effective URL at send time', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.behavior.failures = [httpError(400)];
  await ctx.service.tick(NOW);
  assert.equal(ctx.calls[0]!.url, 'https://hooks.example.com/n8n');
  await ctx.service.saveDedicatedWebhook('https://8.8.8.8/hook-dedicado');
  const id = ctx.deliveries()[0]!.id as number;
  assert.equal((await ctx.service.resend('owner', id)).delivered, true);
  assert.equal(ctx.calls[1]!.url, 'https://8.8.8.8/hook-dedicado');
  ctx.service.removeDedicatedWebhook();
  ctx.db.prepare('DELETE FROM settings WHERE key=?').run('notifications_webhook_url');
  await assert.rejects(ctx.service.sendTest(), { status: 409 });
});

const FENIX_DATA = {
  proprietario: { nome_proprietario: 'Dono Ficticio', cpf_cnpj_prop: '11.111.111/0001-11', email_proprietario: 'dono@example.com', tel_proprietario: '(11) 1111-1111', tipo_pessoa_prop: 'J', outro: 'x' },
  responsavel: { nome_responsavel: 'Resp Ficticio', cpf_cnpj_resp: '222.222.222-22', email_responsavel_uso: 'resp@example.com', tel_responsavel_uso: '(22) 2222-2222', tipo_pessoa_resp: 'F' },
  sameAsOwner: false
};
const BUILDING_PAYLOAD = JSON.stringify({ address: { public_place: 'Rua A', number: '10', complement: 'Sala 2', district: 'Centro', county: 'Salvador', state: 'BA', zip_code: '40000-000' } });

async function firstCertificate(ctx: ReturnType<typeof setup>) {
  await ctx.service.tick(NOW);
  return ctx.calls[0]!.payload.certificates[0] as Record<string, any>;
}

test('client data: owner, different usage responsible and address mapping', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31', 'AVCB', BUILDING_PAYLOAD);
  ctx.fenix.data = FENIX_DATA;
  const cert = await firstCertificate(ctx);
  assert.deepEqual(cert.owner, { name: 'Dono Ficticio', document: '11.111.111/0001-11', email: 'dono@example.com', phone: '(11) 1111-1111', personType: 'J' });
  assert.deepEqual(cert.usageResponsible, { name: 'Resp Ficticio', document: '222.222.222-22', email: 'resp@example.com', phone: '(22) 2222-2222', personType: 'F' });
  assert.equal(cert.usageResponsibleSameAsOwner, false);
  assert.deepEqual(cert.address, { street: 'Rua A', number: '10', complement: 'Sala 2', district: 'Centro', city: 'Salvador', state: 'BA', zipCode: '40000-000' });
  assert.equal(cert.odoo, null);
});

test('client data: same responsible gives null usageResponsible and null address fields when missing', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.fenix.data = { ...FENIX_DATA, sameAsOwner: true };
  const cert = await firstCertificate(ctx);
  assert.equal(cert.usageResponsible, null);
  assert.equal(cert.usageResponsibleSameAsOwner, true);
  assert.equal(cert.owner.name, 'Dono Ficticio');
  assert.deepEqual(Object.values(cert.address), Array(7).fill(null));
});

test('client data: Fenix failure still sends the digest with owner null and logs no personal data', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31', 'AVCB', BUILDING_PAYLOAD);
  ctx.fenix.error = Object.assign(new Error('corpo com Dono Ficticio 11.111.111/0001-11 dono@example.com'), { status: 503 });
  const cert = await firstCertificate(ctx);
  assert.equal(ctx.calls.length, 1);
  assert.equal(cert.owner, null);
  assert.equal(cert.usageResponsible, null);
  assert.equal(cert.usageResponsibleSameAsOwner, null);
  assert.equal(cert.address.street, 'Rua A');
  assert.equal(ctx.warns.length, 1);
  assert.deepEqual(ctx.warns[0]!.meta, { status: 503, errorName: 'Error' });
  const logged = JSON.stringify(ctx.warns);
  for (const secret of ['Dono', '11.111', 'dono@', 'Rua A', 'Salvador']) assert.equal(logged.includes(secret), false);
});

test('client data: one Fenix fetch per building even with several certificates, none on retries', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.addCertificate('owner', null, '2', '2027-05-31', 'CLCB', '{}', '1');
  ctx.addCertificate('owner', null, '3', '2027-05-31');
  ctx.fenix.data = FENIX_DATA;
  ctx.behavior.failures.push(httpError(500), httpError(500), httpError(500), httpError(500));
  await ctx.service.tick(NOW);
  assert.deepEqual([...ctx.fenixCalls].sort(), ['b-1', 'b-3']);
  await ctx.service.tick(new Date(NOW.getTime() + minutes(31)));
  assert.equal(ctx.fenixCalls.length, 2);
  assert.ok(ctx.calls.length > 1);
  assert.equal(ctx.calls[1]!.payload.certificates[0].owner.name, 'Dono Ficticio');
  assert.equal(new Set(ctx.calls.map((call) => call.key)).size, 1);
});

test('client data: odoo link present, partner lookup failure and absent link', async () => {
  const ctx = setup();
  ctx.addSync('owner');
  ctx.addCertificate('owner', null, '1', '2027-05-31');
  ctx.addCertificate('owner', null, '2', '2027-05-31');
  const iso = new Date().toISOString();
  ctx.db.prepare('INSERT INTO odoo_project_links (owner_user_id,building_id,odoo_project_id,created_at,updated_at) VALUES (?,?,?,?,?)').run('owner', 'b-1', 77, iso, iso);
  ctx.odooPartner.value = { id: 9, name: 'Cliente Odoo Ficticio' };
  await ctx.service.tick(NOW);
  const certs = ctx.calls[0]!.payload.certificates as Array<Record<string, any>>;
  assert.deepEqual(certs.find((cert) => cert.buildingId === 'b-1')!.odoo, { projectId: 77, partnerId: 9, partnerName: 'Cliente Odoo Ficticio' });
  assert.equal(certs.find((cert) => cert.buildingId === 'b-2')!.odoo, null);

  const failing = setup();
  failing.addSync('owner');
  failing.addCertificate('owner', null, '1', '2027-05-31');
  failing.db.prepare('INSERT INTO odoo_project_links (owner_user_id,building_id,odoo_project_id,created_at,updated_at) VALUES (?,?,?,?,?)').run('owner', 'b-1', 77, iso, iso);
  failing.odooPartner.error = new Error('falha odoo');
  assert.deepEqual((await firstCertificate(failing)).odoo, { projectId: 77, partnerId: null, partnerName: null });
});

test('client data: linked account fetches with the connection data user and its own building', async () => {
  const ctx = setup({ includePrimary: false });
  const dataUser = ctx.addConnection('c1');
  ctx.addSync(dataUser);
  ctx.addCertificate(dataUser, 'c1', '1', '2027-05-31');
  const users: string[] = [];
  const service = createService(ctx.repo, {
    send: async (_url, payload) => { ctx.calls.push({ url: '', payload: payload as Record<string, any>, key: '' }); },
    validateUrl: async () => undefined,
    sleep: async () => {},
    fetchClientData: async (userId) => { users.push(userId); return FENIX_DATA; },
    fetchOdooPartner: async () => null,
    warn: () => {},
    info: () => {}
  });
  await service.tick(NOW);
  assert.deepEqual(users, [dataUser]);
});

test('test send uses the configured time zone and fake client data', async () => {
  const ctx = setup({ timeZone: 'Pacific/Kiritimati' });
  const now = new Date();
  await ctx.service.sendTest();
  const payload = ctx.calls[0]!.payload;
  const { localDate } = localDateTimeAt(now, 'Pacific/Kiritimati');
  assert.equal(payload.timeZone, 'Pacific/Kiritimati');
  assert.ok([localDate, localDateTimeAt(new Date(), 'Pacific/Kiritimati').localDate].includes(payload.localDate));
  const cert = payload.certificates[0];
  assert.equal(daysBetween(payload.localDate, cert.validUntil), 30);
  assert.equal(cert.owner.name, 'Proprietário Exemplo (teste)');
  assert.equal(cert.owner.document, '00.000.000/0000-00');
  assert.equal(cert.owner.email, 'teste@example.com');
  assert.equal(cert.owner.phone, '(00) 0000-0000');
  assert.equal(cert.odoo.projectId, 0);
  assert.equal(ctx.fenixCalls.length, 0);
});
