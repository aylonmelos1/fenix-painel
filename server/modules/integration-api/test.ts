import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { request as httpRequest } from 'node:http';
import Database from 'better-sqlite3';
import { sessionGate } from '../../core/auth.js';
import { createRouter, integrationSignature, type IntegrationReads } from './controller.js';
import { createIntegrationReads } from './service.js';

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
