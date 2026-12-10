import test from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import {
  buildCertificateExpiryItems,
  certificateExpirySettingsFromStored,
  createCertificateExpirySchema,
  DEFAULT_CERTIFICATE_EXPIRY_SETTINGS,
  daysBetweenDateOnly,
  isCertificateExpiryDigestDue,
  localDateTimeAt,
  parseCertificateExpirySettings,
  prepareCertificateExpiryDigest,
  selectEligibleCertificateExpiryAccounts
} from './certificate-expiry.js';
import { extractFenixMeta } from './fenix.js';

const settings = { days: [30], time: '08:00', timeZone: 'America/Bahia', includePrimary: true };

export function registerCertificateExpiryTests(register: typeof test): void {
register('loads editable defaults and validates sorted unique positive days, time, and IANA zone', () => {
  assert.deepEqual(certificateExpirySettingsFromStored(undefined), DEFAULT_CERTIFICATE_EXPIRY_SETTINGS);
  assert.deepEqual(parseCertificateExpirySettings(settings), settings);
  assert.throws(() => parseCertificateExpirySettings({ ...settings, days: [30, 30] }), /não podem se repetir/);
  assert.throws(() => parseCertificateExpirySettings({ ...settings, days: [60, 30] }), /menor para o maior/);
  assert.throws(() => parseCertificateExpirySettings({ ...settings, days: [0] }), /inteiros positivos/);
  assert.throws(() => parseCertificateExpirySettings({ ...settings, time: '24:00' }), /HH:mm/);
  assert.throws(() => parseCertificateExpirySettings({ ...settings, timeZone: 'Not/A_Timezone' }), /IANA válido/);
});

register('extracts the validity date from the official nested Fênix certificate field', () => {
  assert.equal(extractFenixMeta({ certificado_aprovacao_externo: { data_validade: '2027-05-31' } }).dataValidade, '2027-05-31');
});

register('uses only official Fênix expiry dates and matches exact lead-day thresholds', () => {
  const rows = [
    { id: 'process-avcb', protocol: 'A-30', type: 'Certificado AVCB', buildingReference: 'Edifício Sintético', address: 'Rua Endereço Sentinela, 123', payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-05-31' }, estimatedValidityDate: '2027-06-01' }) },
    { id: 'process-clcb', protocol: 'C-30', type: 'Solicitação', buildingReference: 'Loja Sintética', payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-05-31', tipoSolicitacaoSlug: 'emissao_clcb' } }) },
    { id: 'outside-threshold', protocol: 'A-31', type: 'AVCB', payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-06-01' } }) },
    { id: 'missing-official-date', protocol: 'A-estimate', type: 'AVCB', payload: JSON.stringify({ estimatedValidityDate: '2027-05-31' }) },
    { id: 'invalid-official-date', protocol: 'C-invalid', type: 'CLCB', payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-02-29' } }) },
    { id: 'other-type', protocol: 'P-30', type: 'Projeto técnico', payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-05-31' } }) }
  ];
  const items = buildCertificateExpiryItems(rows, settings, '2027-05-01');
  assert.deepEqual(items.map((item) => item.protocol), ['A-30', 'C-30']);
  assert.equal(items[0]?.buildingReference, 'Edifício Sintético');
  assert.doesNotMatch(JSON.stringify(items), /Rua Endereço Sentinela, 123/);
  assert.equal(daysBetweenDateOnly('2027-05-01', '2027-05-31'), 30);
});

register('computes local schedule boundaries across midnight and the spring DST jump', () => {
  const beforeBahiaTime = new Date('2027-05-02T10:59:00Z');
  const atBahiaTime = new Date('2027-05-02T11:00:00Z');
  assert.equal(localDateTimeAt(beforeBahiaTime, 'America/Bahia').localDate, '2027-05-02');
  assert.equal(localDateTimeAt(new Date('2027-05-02T02:59:00Z'), 'America/Bahia').localDate, '2027-05-01');
  assert.equal(isCertificateExpiryDigestDue(beforeBahiaTime, settings), false);
  assert.equal(isCertificateExpiryDigestDue(atBahiaTime, settings), true);

  const dstSettings = { ...settings, time: '02:30', timeZone: 'America/New_York' };
  assert.deepEqual(localDateTimeAt(new Date('2027-03-14T06:59:00Z'), dstSettings.timeZone), {
    localDate: '2027-03-14', hour: 1, minute: 59
  });
  assert.equal(isCertificateExpiryDigestDue(new Date('2027-03-14T06:59:00Z'), dstSettings), false);
  assert.equal(isCertificateExpiryDigestDue(new Date('2027-03-14T07:30:00Z'), dstSettings), true);
});

register('includes the primary account only by explicit opt-in and linked accounts only with active webhook opt-in', () => {
  const accounts = selectEligibleCertificateExpiryAccounts('owner', false, [
    { id: 'enabled', dataUserId: 'data-1', label: 'Conta conectada', status: 'active', paused: 0, webhookEnabled: 1 },
    { id: 'disabled', dataUserId: 'data-2', label: 'Sem opt-in', status: 'active', paused: 0, webhookEnabled: 0 },
    { id: 'paused', dataUserId: 'data-3', label: 'Pausada', status: 'active', paused: 1, webhookEnabled: 1 },
    { id: 'reauth', dataUserId: 'data-4', label: 'Reautenticação', status: 'reauth_required', paused: 0, webhookEnabled: 1 }
  ]);
  assert.deepEqual(accounts.map(({ key }) => key), ['connection:enabled']);
  assert.deepEqual(selectEligibleCertificateExpiryAccounts('owner', true, []).map(({ key }) => key), ['primary']);
});

register('includes a short building reference in the digest and excludes the full address', () => {
  const addressSentinel = 'Rua Endereço Completo Sentinela, 987';
  const items = buildCertificateExpiryItems([{
    id: 'process-building',
    protocol: 'B-30',
    type: 'AVCB',
    buildingReference: 'Edificação Sintética',
    address: addressSentinel,
    payload: JSON.stringify({ fenixMeta: { dataValidade: '2027-05-31' } })
  }], settings, '2027-05-01');
  const database = new Database(':memory:');
  database.pragma('foreign_keys = ON');
  database.exec('CREATE TABLE users (id TEXT PRIMARY KEY)');
  database.exec('INSERT INTO users(id) VALUES (\'owner\')');
  createCertificateExpirySchema(database);
  const digest = prepareCertificateExpiryDigest(database, {
    ownerUserId: 'owner',
    account: { key: 'primary', dataUserId: 'owner', connectionId: null, label: 'Conta principal' },
    localDate: '2027-05-01',
    timeZone: 'America/Bahia',
    occurredAt: '2027-05-01T11:00:00.000Z',
    items
  }, () => 1);
  assert.ok(digest);
  assert.equal(digest.payload.certificates[0]?.buildingReference, 'Edificação Sintética');
  assert.doesNotMatch(JSON.stringify(digest.payload), /Rua Endereço Completo Sentinela, 987|address/i);
  database.close();
});

register('persists account-day and certificate item claims so ticks and timezone changes cannot duplicate delivery', () => {
  const database = new Database(':memory:');
  database.pragma('foreign_keys = ON');
  database.exec('CREATE TABLE users (id TEXT PRIMARY KEY)');
  database.exec('INSERT INTO users(id) VALUES (\'owner\')');
  createCertificateExpirySchema(database);
  const input = {
    ownerUserId: 'owner',
    account: { key: 'primary', dataUserId: 'owner', connectionId: null, label: 'Conta principal' },
    localDate: '2027-05-01',
    timeZone: 'America/Bahia',
    occurredAt: '2027-05-01T11:00:00.000Z',
    items: [{
      processId: 'process-1', buildingReference: 'Edifício Sintético', certificateType: 'AVCB' as const, validUntil: '2027-05-31',
      daysRemaining: 30, thresholdDays: 30, protocol: 'A-30'
    }]
  };
  let createdDeliveries = 0;
  const createDelivery = () => ++createdDeliveries;
  const empty = prepareCertificateExpiryDigest(database, { ...input, items: [] }, createDelivery);
  const first = prepareCertificateExpiryDigest(database, input, createDelivery);
  const sameDay = prepareCertificateExpiryDigest(database, input, createDelivery);
  const changedLocalDate = prepareCertificateExpiryDigest(database, { ...input, localDate: '2027-05-02' }, createDelivery);
  assert.equal(empty, null);
  assert.ok(first);
  assert.equal(first.items.length, 1);
  assert.equal(first.payload.certificates[0]?.buildingReference, 'Edifício Sintético');
  assert.doesNotMatch(JSON.stringify(first.payload), /address|base64|pdf/i);
  assert.equal(sameDay, null);
  assert.equal(changedLocalDate, null);
  assert.equal(createdDeliveries, 1);
  assert.equal((database.prepare('SELECT count(*) AS count FROM certificate_expiry_digests').get() as { count: number }).count, 1);
  assert.equal((database.prepare('SELECT count(*) AS count FROM certificate_expiry_digest_items').get() as { count: number }).count, 1);
  database.close();
});
}
