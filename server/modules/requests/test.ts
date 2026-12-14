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
  const service = createService(createRepository(db));
  return { db, service };
}

function addUser(db: Database.Database, id: string) {
  db.prepare('INSERT INTO users (id,email,name,created_at) VALUES (?,?,?,?)')
    .run(id, id + '@example.invalid', id, '2026-01-01T00:00:00.000Z');
}

function addRequest(db: Database.Database, input: {
  id: string;
  userId: string;
  connectionId?: string | null;
  protocol?: string;
  requestNumber?: string;
  protocolNumber?: string;
  serviceType?: string;
  status?: string;
  renewal?: string;
  event?: string;
  municipality?: string;
  protocolDate?: string;
  updatedAt?: string;
}) {
  db.prepare(`INSERT INTO fenix_account_requests (
    id,user_id,source_connection_id,process_id,remote_id,remote_building_id,building_id,building_reference,municipality,
    protocol,request_number,protocol_number,service_type,status,renewal,event,protocol_date,notification_number,acp_protocol,avcb_number,dae_number,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    input.id, input.userId, input.connectionId ?? null, 'process-' + input.id, 'remote-' + input.id, 'building-' + input.id,
    null, 'Edificação ' + input.id, input.municipality ?? 'Salvador', input.protocol ?? '', input.requestNumber ?? '',
    input.protocolNumber ?? '', input.serviceType ?? 'Solicitação', input.status ?? '', input.renewal ?? '', input.event ?? '',
    input.protocolDate ?? '', 'notificação', 'ACP', 'AVCB', 'DAE', input.updatedAt ?? '2026-01-01T00:00:00.000Z'
  );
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

test('requests preserve owner scope, linked accounts, ordering and response mapping', async (t) => {
  const { db, service } = setup();
  addUser(db, 'owner');
  addUser(db, 'linked');
  addUser(db, 'other-owner');
  addUser(db, 'foreign-linked');
  db.prepare('INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,paused,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run('connection-1', 'owner', 'linked', 'fenix-1', 'Conta acompanhada', 1, '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z');
  db.prepare('INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('connection-2', 'other-owner', 'foreign-linked', 'fenix-2', 'Outra conta', '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z');
  addRequest(db, { id: 'main', userId: 'owner', protocol: 'P-1', requestNumber: 'REQ-1', protocolNumber: 'PRT-1', serviceType: 'AVCB', status: 'Análise', renewal: 'sim', event: 'vistoria', municipality: 'Salvador', protocolDate: '2026-02-01', updatedAt: '2026-02-02' });
  addRequest(db, { id: 'linked', userId: 'linked', connectionId: 'connection-1', protocol: 'P-2', requestNumber: 'REQ-2', protocolDate: '2026-03-01', updatedAt: '2026-03-02' });
  addRequest(db, { id: 'foreign', userId: 'foreign-linked', connectionId: 'connection-2', protocolDate: '2026-04-01', updatedAt: '2026-04-02' });
  const base = await startServer(t, service);
  const response = await fetch(base + '/requests');
  assert.equal(response.status, 200);
  const body = await response.json() as { requests: Array<Record<string, unknown>> };
  assert.deepEqual(body.requests.map((item) => item.id), ['linked', 'main']);
  assert.deepEqual(body.requests[0], {
    id: 'linked', processId: 'process-linked', remoteId: 'remote-linked', remoteBuildingId: 'building-linked',
    buildingId: null, buildingReference: 'Edificação linked', municipality: 'Salvador', protocol: 'P-2',
    requestNumber: 'REQ-2', protocolNumber: '', serviceType: 'Solicitação', status: '', renewal: '', event: '',
    protocolDate: '2026-03-01', notificationNumber: 'notificação', acpProtocol: 'ACP', avcbNumber: 'AVCB',
    daeNumber: 'DAE', updatedAt: '2026-03-02', sourceConnectionId: 'connection-1',
    sourceAccountName: 'Conta acompanhada', sourceAccountPaused: true
  });
  assert.equal(body.requests[1]!.sourceConnectionId, null);
  assert.equal(body.requests[1]!.sourceAccountName, null);
  assert.equal(body.requests[1]!.sourceAccountPaused, false);
});

test('requests apply the existing local filters and query aliases', async (t) => {
  const { db, service } = setup();
  addUser(db, 'owner');
  addUser(db, 'linked');
  db.prepare('INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .run('connection-1', 'owner', 'linked', 'fenix-1', 'Conta acompanhada', '2026-01-02T00:00:00.000Z', '2026-01-02T00:00:00.000Z');
  addRequest(db, { id: 'match', userId: 'linked', connectionId: 'connection-1', protocol: '2027/003', requestNumber: 'REQ-003', protocolNumber: 'PRT-003', serviceType: 'Renovação AVCB', status: 'Pendente', renewal: 'Sim', event: 'Retificação', municipality: 'Salvador' });
  addRequest(db, { id: 'other', userId: 'owner', protocol: '2027/004', requestNumber: 'REQ-004', serviceType: 'AVCB', status: 'Concluído', renewal: 'Não', event: 'Vistoria', municipality: 'Feira de Santana' });
  const base = await startServer(t, service);
  const response = await fetch(base + '/requests?tipoServico=avcb&status=pendente&renovacao=sim&evento=retif&solicitacao=003&protocolo=2027%2F003&municipio=salvador');
  assert.equal(response.status, 200);
  const body = await response.json() as { requests: Array<Record<string, unknown>> };
  assert.deepEqual(body.requests.map((item) => item.id), ['match']);
  const precedence = await fetch(base + '/requests?tipoServico=renovacao&serviceType=avcb');
  assert.deepEqual(((await precedence.json()) as { requests: Array<Record<string, unknown>> }).requests.map((item) => item.id), ['match']);
});

test('requests keep the existing error response when the repository fails', async (t) => {
  const service = createService({ listRequests: () => { throw new Error('Falha simulada.'); } } as any);
  const base = await startServer(t, service);
  const response = await fetch(base + '/requests');
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'Falha simulada.' });
});
