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
  migrate(db);
  const queue = { queued: 2, recentCount: 3, limitPerMinute: 60 };
  const service = createService(createRepository(db), { getRequestQueueState: () => queue });
  return { db, service, queue };
}

function addUser(db: Database.Database, id: string, lastSync: string | null = null) {
  db.prepare('INSERT INTO users (id,email,name,created_at,last_sync) VALUES (?,?,?,?,?)').run(id, `${id}@example.invalid`, id, '2026-01-01T00:00:00.000Z', lastSync);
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
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
}

test('notifications preserve account scope and selected-building visibility', () => {
  const { db, service } = setup();
  addUser(db, 'owner');
  addUser(db, 'linked');
  addUser(db, 'other');
  db.prepare('INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('connection-1', 'owner', 'linked', 'fenix-1', 'Conta acompanhada', '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z');
  db.prepare('INSERT INTO buildings (id,user_id,source_connection_id,remote_id,reference,municipality,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('selected-building', 'linked', 'connection-1', 'remote-selected', 'Selecionada', 'Salvador', '2026-01-03T00:00:00.000Z');
  db.prepare('INSERT INTO buildings (id,user_id,source_connection_id,remote_id,reference,municipality,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('hidden-building', 'linked', 'connection-1', 'remote-hidden', 'Oculta', 'Salvador', '2026-01-03T00:00:00.000Z');
  db.prepare('INSERT INTO fenix_connection_buildings (connection_id,remote_building_id,updated_at,selected) VALUES (?,?,?,?)')
    .run('connection-1', 'remote-selected', '2026-01-03T00:00:00.000Z', 1);
  const insert = db.prepare('INSERT INTO notifications (user_id,building_id,title,message,created_at,read_at) VALUES (?,?,?,?,?,?)');
  insert.run('owner', null, 'Conta principal', 'Mensagem principal', '2026-01-04T00:00:00.000Z', null);
  insert.run('linked', 'selected-building', 'Conta acompanhada', 'Mensagem visível', '2026-01-04T00:00:00.000Z', '2026-01-05T00:00:00.000Z');
  insert.run('linked', 'hidden-building', 'Edificação não selecionada', 'Não deve aparecer', '2026-01-06T00:00:00.000Z', null);
  insert.run('other', null, 'Outro usuário', 'Não deve aparecer', '2026-01-07T00:00:00.000Z', null);

  const result = service.listNotifications('owner');
  assert.deepEqual(result.notifications.map((item: any) => item.title), ['Conta acompanhada', 'Conta principal']);
  assert.equal(result.unreadCount, 1);
  assert.equal((result.notifications[0] as any).sourceAccountName, 'Conta acompanhada');
  assert.equal((result.notifications[0] as any).sourceConnectionId, 'connection-1');
  assert.equal((result.notifications[0] as any).sourceAccountPaused, 0);
});

test('sync status preserves idle, history, running and error responses', async (t) => {
  const { db, service, queue } = setup();
  addUser(db, 'owner', '2026-01-08T10:00:00.000Z');
  const base = await startServer(t, service);
  const fetchStatus = async () => {
    const response = await fetch(`${base}/sync/status`);
    assert.equal(response.status, 200);
    return response.json();
  };

  assert.deepEqual(await fetchStatus(), {
    status: 'idle',
    startedAt: null,
    completedAt: null,
    lastSync: '2026-01-08T10:00:00.000Z',
    phase: null,
    total: 0,
    processed: 0,
    failed: 0,
    message: '',
    requestQueue: queue
  });

  db.prepare('INSERT INTO history_refresh_state (user_id,status,started_at,completed_at,total_count,processed_count,failed_count,message) VALUES (?,?,?,?,?,?,?,?)')
    .run('owner', 'success', '2026-01-08T11:00:00.000Z', '2026-01-08T12:00:00.000Z', 8, 7, 1, 'Histórico concluído.');
  assert.deepEqual(await fetchStatus(), {
    status: 'success',
    startedAt: '2026-01-08T11:00:00.000Z',
    completedAt: '2026-01-08T12:00:00.000Z',
    lastSync: '2026-01-08T10:00:00.000Z',
    phase: 'history',
    total: 8,
    processed: 7,
    failed: 1,
    message: 'Histórico concluído.',
    requestQueue: queue
  });

  db.prepare('INSERT INTO sync_runs (user_id,started_at,status,message) VALUES (?,?,?,?)')
    .run('owner', '2026-01-08T13:00:00.000Z', 'running', '');
  assert.deepEqual(await fetchStatus(), {
    status: 'running',
    startedAt: '2026-01-08T13:00:00.000Z',
    lastSync: '2026-01-08T10:00:00.000Z',
    phase: 'sync',
    total: 8,
    processed: 7,
    failed: 1,
    message: 'Sincronizando os dados do Fênix.',
    requestQueue: queue
  });

  db.prepare('INSERT INTO sync_runs (user_id,started_at,completed_at,status,message) VALUES (?,?,?,?,?)')
    .run('owner', '2026-01-08T13:00:00.000Z', '2026-01-08T14:00:00.000Z', 'error', 'Falha controlada.');
  assert.deepEqual(await fetchStatus(), {
    status: 'error',
    startedAt: '2026-01-08T13:00:00.000Z',
    completedAt: '2026-01-08T14:00:00.000Z',
    lastSync: '2026-01-08T10:00:00.000Z',
    phase: 'sync',
    total: 0,
    processed: 0,
    failed: 0,
    message: 'Falha controlada.',
    requestQueue: queue
  });
});
