import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import Database from 'better-sqlite3';
import express from 'express';
import { migrate } from '../../core/migrations.js';
import { errorHandler } from '../../core/errors.js';
import { createRouter } from './controller.js';
import { createRepository } from './repository.js';
import { createService } from './service.js';

function setup() {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  migrate(db);
  const service = createService(createRepository(db), {
    getSetting: (key) => key === 'renewal_window_months' ? '2' : key === 'renewal_overdue_limit_days' ? '60' : undefined,
    now: () => new Date('2026-04-15T12:00:00.000Z')
  });
  return { db, service };
}

function addUser(db: Database.Database, id: string) {
  db.prepare('INSERT INTO users (id,email,name,created_at) VALUES (?,?,?,?)')
    .run(id, id + '@example.invalid', id, '2026-01-01T00:00:00.000Z');
}

function addBuilding(db: Database.Database, input: { id: string; userId: string; connectionId?: string | null; remoteId?: string | null }) {
  db.prepare('INSERT INTO buildings (id,user_id,source_connection_id,remote_id,reference,municipality,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run(input.id, input.userId, input.connectionId ?? null, input.remoteId ?? null, 'Edificação ' + input.id, 'Salvador', '2026-01-01T00:00:00.000Z');
}

function addRenewal(db: Database.Database, input: { id: string; userId: string; buildingId: string; protocol: string; connectionId?: string | null; approvedAt?: string; type?: string }) {
  db.prepare('INSERT INTO processes (id,user_id,source_connection_id,building_id,protocol,type,status,stage,updated_at,payload) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(input.id, input.userId, input.connectionId ?? null, input.buildingId, input.protocol, input.type ?? 'AVCB', 'Regular', 'Homologado', '2026-01-01T00:00:00.000Z', '{}');
  db.prepare('INSERT INTO process_histories (user_id,process_id,timeline_json) VALUES (?,?,?)')
    .run(input.userId, input.id, JSON.stringify([{ label: 'Processo homologado', date: input.approvedAt ?? '2025-05-10T12:00:00.000Z' }]));
}

async function startServer(t: test.TestContext, service: ReturnType<typeof createService>) {
  const app = express();
  app.use((req, res, next) => {
    res.locals.user = { id: String(req.headers['x-user-id'] || 'owner'), demo: false };
    next();
  });
  app.use('/api', createRouter(service));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api';
}

test('renewals preserve owner and selected linked-account scope and response mapping', async (t) => {
  const { db, service } = setup();
  addUser(db, 'owner');
  addUser(db, 'linked');
  addUser(db, 'other-owner');
  addUser(db, 'foreign-linked');
  db.prepare('INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,paused,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run('connection-1', 'owner', 'linked', 'fenix-1', 'Conta acompanhada', 1, '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z');
  db.prepare('INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('connection-2', 'other-owner', 'foreign-linked', 'fenix-2', 'Outra conta', '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z');
  addBuilding(db, { id: 'building-owner', userId: 'owner' });
  addBuilding(db, { id: 'building-linked', userId: 'linked', connectionId: 'connection-1', remoteId: 'remote-building' });
  addBuilding(db, { id: 'building-foreign', userId: 'foreign-linked', connectionId: 'connection-2', remoteId: 'foreign-building' });
  db.prepare('INSERT INTO fenix_connection_buildings (connection_id,remote_building_id,selected,updated_at) VALUES (?,?,?,?)')
    .run('connection-1', 'remote-building', 1, '2026-01-02T00:00:00.000Z');
  db.prepare('INSERT INTO fenix_connection_buildings (connection_id,remote_building_id,selected,updated_at) VALUES (?,?,?,?)')
    .run('connection-2', 'foreign-building', 1, '2026-01-02T00:00:00.000Z');
  addRenewal(db, { id: 'technicalproject:owner', userId: 'owner', buildingId: 'building-owner', protocol: 'P-1' });
  addRenewal(db, { id: 'technicalproject:linked', userId: 'linked', buildingId: 'building-linked', protocol: 'P-2', connectionId: 'connection-1' });
  addRenewal(db, { id: 'technicalproject:foreign', userId: 'foreign-linked', buildingId: 'building-foreign', protocol: 'P-3' });
  const base = await startServer(t, service);
  const response = await fetch(base + '/renewals');
  assert.equal(response.status, 200);
  const body = await response.json() as { windowMonths: number; overdueLimitDays: number; renewals: Array<Record<string, unknown>> };
  assert.equal(body.windowMonths, 2);
  assert.equal(body.overdueLimitDays, 60);
  assert.deepEqual(body.renewals.map((item) => item.id).sort(), ['technicalproject:linked', 'technicalproject:owner']);
  assert.deepEqual(body.renewals.find((item) => item.id === 'technicalproject:linked'), {
    id: 'technicalproject:linked', buildingId: 'building-linked', buildingReference: 'Edificação building-linked',
    sourceAccountName: 'Conta acompanhada', sourceConnectionId: 'connection-1', sourceAccountPaused: true,
    municipality: 'Salvador', protocol: 'P-2', type: 'AVCB', status: 'Regular', stage: 'Homologado',
    homologatedAt: '2025-05-10T12:00:00.000Z', renewalAt: '2026-05-10T15:00:00.000Z',
    monthsUntilRenewal: 1, daysUntilRenewal: 25, severity: 'attention', urgency: 'next', disposition: null
  });
});

test('renewals preserve the archived view and choose the latest homologation for a protocol', async (t) => {
  const { db, service } = setup();
  addUser(db, 'owner');
  addBuilding(db, { id: 'building', userId: 'owner' });
  addRenewal(db, { id: 'technicalproject:old', userId: 'owner', buildingId: 'building', protocol: 'P-1', approvedAt: '2024-05-10T12:00:00.000Z' });
  addRenewal(db, { id: 'technicalproject:new', userId: 'owner', buildingId: 'building', protocol: 'P-1', approvedAt: '2025-05-10T12:00:00.000Z' });
  db.prepare('INSERT INTO renewal_dispositions (process_id,disposition,updated_at) VALUES (?,?,?)')
    .run('technicalproject:old', 'archived', '2026-01-01T00:00:00.000Z');
  const base = await startServer(t, service);
  const active = await fetch(base + '/renewals');
  assert.deepEqual(((await active.json()) as { renewals: Array<Record<string, unknown>> }).renewals.map((item) => item.id), ['technicalproject:new']);
  const archived = await fetch(base + '/renewals?view=archived');
  assert.deepEqual(((await archived.json()) as { renewals: Array<Record<string, unknown>> }).renewals.map((item) => item.id), ['technicalproject:old']);
});
