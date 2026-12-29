import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { request as httpRequest } from 'node:http';
import Database from 'better-sqlite3';
import { sessionGate } from '../../core/auth.js';
import { createRouter, integrationSignature, type IntegrationReads } from './controller.js';
import { createIntegrationReads } from './service.js';
import { createBuildingDetailService } from '../buildings/detail-service.js';
import { getFenixCertificatePayload } from '../../fenix.js';

const secret = 'a'.repeat(64);

function createReads(): IntegrationReads {
  return {
    user(userId) {
      if (userId === 'fenix:101') return { id: userId, demo: false, last_sync: '2026-12-29T10:00:00.000Z' };
      if (userId === 'fenix:202') return { id: userId, demo: true, last_sync: null };
      return undefined;
    },
    me(userId) { return { userId, accounts: [], syncedAt: '2026-12-29T10:00:00.000Z' }; },
    async buildings(user) { return { buildings: [{ owner: user.id }], syncedAt: user.last_sync }; },
    async buildingDetail(user, buildingId) { return buildingId === 'owned' ? { owner: user.id } : null; },
    requests(user) { return { requests: [{ owner: user.id }] }; },
    renewals(user) { return { renewals: [{ owner: user.id }] }; },
    notifications(user) { return { notifications: [{ owner: user.id }] }; },
    syncStatus(user) { return { lastSync: user.last_sync }; },
    log() {}
  };
}

async function withServer(run: (base: string) => Promise<void>, router = createRouter(secret, createReads())) {
  const app = express();
  app.use('/api/integration/v1', router);
  app.use('/api', sessionGate);
  app.get('/api/private', (_req, res) => res.json({ ok: true }));
  const server = app.listen(3001, '127.0.0.1');
  try {
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function requestWithHeaders(base: string, path: string, headers: Record<string, string>, method = 'GET') {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const request = httpRequest(base + path, { method, headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
      response.on('end', () => resolve({ status: response.statusCode || 0, body: Buffer.concat(chunks).toString('utf8') }));
    });
    request.on('error', reject);
    request.end();
  });
}

function signedHeaders(user = '101', path = '/api/integration/v1/buildings', at = String(Math.floor(Date.now() / 1000))) {
  return {
    Host: '127.0.0.1:3001',
    'X-Painel-User': user,
    'X-Painel-Timestamp': at,
    'X-Painel-Signature': integrationSignature(secret, user, at, 'GET', path)
  };
}

test('disabled integration routes return 404', async () => {
  await withServer(async (base) => {
    const response = await fetch(`${base}/api/integration/v1/me`);
    assert.equal(response.status, 404);
  }, createRouter(undefined, createReads()));
});

test('missing, bad, expired, and replayed signatures are rejected', async () => {
  await withServer(async (base) => {
    const path = '/api/integration/v1/buildings';
    const missing = await requestWithHeaders(base, path, { Host: '127.0.0.1:3001' });
    assert.equal(missing.status, 404, missing.body);
    const bad = signedHeaders();
    bad['X-Painel-Signature'] = 'wrong';
    assert.equal((await requestWithHeaders(base, path, bad)).status, 401);
    const old = String(Math.floor(Date.now() / 1000) - 31);
    assert.equal((await requestWithHeaders(base, path, signedHeaders('101', path, old))).status, 401);
    const replay = signedHeaders('101', '/api/integration/v1/me');
    assert.equal((await requestWithHeaders(base, path, replay)).status, 401);
  });
});

test('proxy headers and incorrect host are rejected', async () => {
  await withServer(async (base) => {
    const path = '/api/integration/v1/me';
    const proxy = { ...signedHeaders('101', path), 'X-Forwarded-For': '127.0.0.1' };
    assert.equal((await requestWithHeaders(base, path, proxy)).status, 404);
    const wrongHost = { ...signedHeaders('101', path), Host: 'localhost:3001' };
    assert.equal((await requestWithHeaders(base, path, wrongHost)).status, 404);
  });
});

test('grant user is numeric, existing, and not demo', async () => {
  await withServer(async (base) => {
    const path = '/api/integration/v1/me';
    assert.equal((await requestWithHeaders(base, path, signedHeaders('abc', path))).status, 404);
    assert.equal((await requestWithHeaders(base, path, signedHeaders('303', path))).status, 404);
    assert.equal((await requestWithHeaders(base, path, signedHeaders('202', path))).status, 404);
  });
});

test('routes scope their reads to the grant user and include sync time', async () => {
  await withServer(async (base) => {
    const path = '/api/integration/v1/buildings';
    const response = await requestWithHeaders(base, path, signedHeaders('101', path));
    assert.equal(response.status, 200);
    assert.deepEqual(JSON.parse(response.body), {
      buildings: [{ owner: 'fenix:101' }],
      syncedAt: '2026-12-29T10:00:00.000Z'
    });
    const detailPath = '/api/integration/v1/buildings/foreign';
    const detail = await requestWithHeaders(base, detailPath, signedHeaders('101', detailPath));
    assert.equal(detail.status, 404);
    const userB = '/api/integration/v1/requests';
    const bResponse = await requestWithHeaders(base, userB, signedHeaders('101', userB));
    assert.equal(JSON.parse(bResponse.body).requests[0].owner, 'fenix:101');
    const forged = `${userB}?userId=202`;
    const forgedResponse = await requestWithHeaders(base, forged, signedHeaders('101', forged));
    assert.equal(JSON.parse(forgedResponse.body).requests[0].owner, 'fenix:101');
  });
});

test('ordinary API routes still require a session cookie', async () => {
  await withServer(async (base) => {
    const response = await requestWithHeaders(base, '/api/private', {});
    assert.equal(response.status, 401);
  });
});

test('rate limit returns 429', async () => {
  await withServer(async (base) => {
    const path = '/api/integration/v1/buildings';
    let status = 0;
    for (let index = 0; index < 61; index += 1) {
      status = (await requestWithHeaders(base, path, signedHeaders())).status;
    }
    assert.equal(status, 429);
  });
});

test('only GET integration routes are registered', async () => {
  await withServer(async (base) => {
    const path = '/api/integration/v1/me';
    const response = await requestWithHeaders(base, path, signedHeaders('101', path), 'POST');
    assert.equal(response.status, 404);
    const head = await requestWithHeaders(base, path, signedHeaders('101', path), 'HEAD');
    assert.equal(head.status, 404);
  });
});


test('me never returns user name, email, or document fields', async () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, demo INTEGER NOT NULL, last_sync TEXT, name TEXT, email TEXT, cpf TEXT)');
  db.exec('CREATE TABLE fenix_connections (id TEXT, owner_user_id TEXT, label TEXT, status TEXT, paused INTEGER, created_at TEXT)');
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run('fenix:101', 0, '2026-12-29T10:00:00.000Z', 'Pessoa Teste', 'pessoa@example.invalid', '12345678900');
  db.prepare('INSERT INTO fenix_connections VALUES (?,?,?,?,?,?)').run('connection-1', 'fenix:101', 'Conta acompanhada', 'reauth_required', 0, '2026-12-28T10:00:00.000Z');
  const services = {
    buildings: async () => ({ buildings: [] }),
    buildingDetail: async () => null,
    requests: () => ({ requests: [] }),
    renewals: () => ({ renewals: [] }),
    notifications: () => ({ notifications: [] }),
    syncStatus: () => ({ status: 'idle' }),
    log() {}
  };
  const reads = createIntegrationReads(db, services);
  await withServer(async (base) => {
    const path = '/api/integration/v1/me';
    const response = await requestWithHeaders(base, path, signedHeaders('101', path));
    assert.equal(response.status, 200);
    const body = response.body;
    assert.equal(body.includes('Pessoa Teste'), false);
    assert.equal(body.includes('pessoa@example.invalid'), false);
    assert.equal(body.includes('12345678900'), false);
    assert.match(body, /reauth_required/);
  }, createRouter(secret, reads));
  db.close();
});


test('all integration responses remove synthetic private fields and detail reads stay read-only', async () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE users (id TEXT PRIMARY KEY, demo INTEGER NOT NULL, last_sync TEXT, name TEXT, email TEXT, cpf TEXT)');
  db.exec('CREATE TABLE fenix_connections (id TEXT, owner_user_id TEXT, label TEXT, status TEXT, paused INTEGER, created_at TEXT)');
  db.exec('CREATE TABLE buildings (id TEXT, source_connection_id TEXT)');
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run('fenix:101', 0, '2026-12-29T10:00:00.000Z', 'Pessoa Sintética', 'privacy@example.invalid', '12345678900');
  db.prepare('INSERT INTO fenix_connections VALUES (?,?,?,?,?,?)').run('connection-1', 'fenix:101', 'Pessoa Privada Exemplo', 'reauth_required', 0, '2026-12-28T10:00:00.000Z');
  db.prepare('INSERT INTO fenix_connections VALUES (?,?,?,?,?,?)').run('connection-2', 'fenix:101', 'Outra Pessoa Privada', 'active', 1, '2026-12-29T10:00:00.000Z');
  db.prepare('INSERT INTO buildings VALUES (?,?)').run('building-1', 'connection-1');
  db.prepare('INSERT INTO buildings VALUES (?,?)').run('building-2', 'connection-2');
  let detailOptions: { readOnly?: boolean } | undefined;
  const privateFixture = {
    contact: { email: 'privacy@example.invalid', cpf: '12345678900', cnpj: '12345678000199', phone: '+55 71 99999-0000' },
    raw: { nested: { email: 'privacy@example.invalid' } },
    payload: { cpf: '12345678900' },
    ciphertext: 'synthetic-ciphertext',
    label: 'Pessoa Privada Exemplo',
    sourceAccountName: 'Outra Pessoa Privada',
    cookie: 'synthetic-cookie',
    token: 'synthetic-token',
    secret: 'synthetic-secret',
    session_ciphertext: 'synthetic-session-ciphertext',
    document_ciphertext: 'synthetic-document-ciphertext',
    settings_ciphertext: 'synthetic-settings-ciphertext'
  };
  const connectedFixtures = [
    { ...privateFixture, sourceConnectionId: 'connection-1', sourceAccountPaused: false },
    { ...privateFixture, sourceConnectionId: 'connection-2', sourceAccountPaused: true }
  ];
  const services = {
    buildings: async () => ({ buildings: connectedFixtures }),
    buildingDetail: async (_user: unknown, id: string, options?: { readOnly?: boolean }) => {
      detailOptions = options;
      return { building: { ...privateFixture, id }, processes: [{ raw: privateFixture }] };
    },
    requests: () => ({ requests: connectedFixtures }),
    renewals: () => ({ renewals: connectedFixtures }),
    notifications: () => ({ notifications: connectedFixtures }),
    syncStatus: () => ({ status: 'idle', details: privateFixture }),
    log() {}
  };
  const reads = createIntegrationReads(db, services);
  await withServer(async (base) => {
    const paths = [
      '/api/integration/v1/me',
      '/api/integration/v1/buildings',
      '/api/integration/v1/buildings/building-1',
      '/api/integration/v1/buildings/building-2',
      '/api/integration/v1/requests',
      '/api/integration/v1/renewals',
      '/api/integration/v1/notifications',
      '/api/integration/v1/sync/status'
    ];
    for (const path of paths) {
      const response = await requestWithHeaders(base, path, signedHeaders('101', path));
      assert.equal(response.status, 200);
      if (path.endsWith('/buildings/building-1')) {
        assert.match(response.body, /reauth_required/, path);
        assert.match(response.body, /"sourceAccountPaused":false/, path);
      } else if (path.endsWith('/buildings/building-2')) {
        assert.match(response.body, /"sourceAccountStatus":"active"/, path);
        assert.match(response.body, /"sourceAccountPaused":true/, path);
      } else {
        assert.match(response.body, /reauth_required/, path);
        assert.match(response.body, /"(?:paused|sourceAccountPaused)":true/, path);
      }
      for (const marker of ['privacy@example.invalid', '12345678900', '12345678000199', '+55 71 99999-0000', 'synthetic-ciphertext', 'synthetic-cookie', 'synthetic-token', 'synthetic-secret', 'synthetic-session-ciphertext', 'synthetic-document-ciphertext', 'synthetic-settings-ciphertext', 'Pessoa Privada Exemplo', 'Outra Pessoa Privada']) {
        assert.equal(response.body.includes(marker), false, path);
      }
      for (const key of ['"email"', '"cpf"', '"cnpj"', '"phone"', '"raw"', '"payload"', '"ciphertext"', '"cookie"', '"token"', '"secret"', '"session_ciphertext"', '"document_ciphertext"', '"settings_ciphertext"', '"label"']) {
        assert.equal(response.body.includes(key), false, path);
      }
    }
  }, createRouter(secret, reads));
  assert.deepEqual(detailOptions, { readOnly: true });
  db.close();
});

test('read-only building detail does not update session state on upstream 401', async () => {
  class SyntheticFenixError extends Error {
    constructor(public status: number) { super('synthetic upstream failure'); }
  }
  const mutations: string[] = [];
  const process = { id: 'technicalproject:7', remote_id: '7', protocol: 'P-7', type: 'ACP', status: '', stage: '', updated_at: '2026-12-29T10:00:00.000Z', payload: '{}' };
  const service = createBuildingDetailService({
    ownedBuilding: () => ({ id: 'building-1', data_user_id: 'fenix:101', remote_id: '1', reference: 'R-1', municipality: 'Salvador', source_connection_id: null }),
    db: { prepare: (sql: string) => sql.startsWith('SELECT p.*')
      ? { all: () => [process] }
      : { run: () => { mutations.push(sql); } } },
    deduplicateProcesses: (items: unknown[]) => items,
    getFenixEdificationProfile: async () => null,
    getTechnicalProjectBuildingProfile: async () => null,
    logger: { info() {} },
    FenixError: SyntheticFenixError,
    storedTechnicalTimeline: () => [],
    getTechnicalProjectDaes: async () => { throw new SyntheticFenixError(401); },
    markUserFenixSessionExpired: () => { mutations.push('mark-expired'); },
    getTechnicalProjectProtocolReceiptInfo: async () => { throw new SyntheticFenixError(401); },
    isApprovedProcess: () => false,
    getTechnicalProjectCertificateInfo: async () => null,
    computeFenixProcessActions: () => []
  });
  const result = await service.getBuildingDetail({ id: 'fenix:101', demo: false }, 'building-1', { readOnly: true });
  assert.ok(result);
  assert.deepEqual(mutations, []);
});

test('read-only building detail does not POST after invalid certificate GET', async () => {
  let allowPostFallback: boolean | undefined;
  let postCalls = 0;
  const process = { id: 'technicalproject:7', remote_id: '7', protocol: 'P-7', type: 'ACP', status: 'aprovado', stage: '', updated_at: '2026-12-29T10:00:00.000Z', payload: '{}' };
  const service = createBuildingDetailService({
    ownedBuilding: () => ({ id: 'building-1', data_user_id: 'fenix:101', remote_id: '1', reference: 'R-1', municipality: 'Salvador' }),
    db: { prepare: (sql: string) => sql.startsWith('SELECT p.*') ? { all: () => [process] } : { run() {} } },
    deduplicateProcesses: (items: unknown[]) => items,
    getFenixEdificationProfile: async () => null,
    getTechnicalProjectBuildingProfile: async () => null,
    logger: { info() {} },
    FenixError: class extends Error { constructor(public status: number) { super('synthetic invalid certificate response'); } },
    storedTechnicalTimeline: () => [],
    getTechnicalProjectDaes: async () => [],
    getTechnicalProjectProtocolReceiptInfo: async () => null,
    getTechnicalProjectCertificateInfo: async (_userId: string, _projectId: string, options: { allowPostFallback?: boolean }) => {
      allowPostFallback = options.allowPostFallback;
      if (options.allowPostFallback) postCalls += 1;
      throw new Error('synthetic invalid GET certificate response');
    },
    isApprovedProcess: () => true,
    computeFenixProcessActions: () => []
  });
  const result = await service.getBuildingDetail({ id: 'fenix:101', demo: false }, 'building-1', { readOnly: true });
  assert.ok(result);
  assert.equal(allowPostFallback, false);
  assert.equal(postCalls, 0);
});

test('certificate GET failure or invalid response never calls POST in read-only mode', async () => {
  let postCalls = 0;
  const fixtures = [
    { get: async () => { throw new Error('synthetic GET failure'); }, encoded: '' },
    { get: async () => ({ data: { arquivo: 'not-a-valid-file' } }), encoded: 'not-a-valid-file' }
  ];
  for (const fixture of fixtures) {
    const payload = await getFenixCertificatePayload({
      get: fixture.get,
      async post() { postCalls += 1; return { data: { arquivo: 'JVBERi0=' } }; }
    }, '7', { allowPostFallback: false });
    assert.equal(payload.encoded, fixture.encoded);
  }
  assert.equal(postCalls, 0);
});

test('global rate limit is shared across signed users', async () => {
  const reads = createReads();
  reads.user = (userId) => ({ id: userId, demo: false, last_sync: null });
  await withServer(async (base) => {
    const path = '/api/integration/v1/buildings';
    let status = 0;
    for (let index = 0; index < 601; index += 1) {
      const user = String(1000 + (index % 11));
      status = (await fetch(base + path, { headers: signedHeaders(user, path) })).status;
    }
    assert.equal(status, 429);
  }, createRouter(secret, reads));
});
