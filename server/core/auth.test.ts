import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express from 'express';
import { COOKIE_NAME, PUBLIC_API_ROUTES, sessionGate } from './auth.js';
import { installHttpMiddleware } from './http.js';
import { db } from './db.js';
import { addSession } from '../store.js';

async function withApp(run: (baseUrl: string, calls: string[]) => Promise<void>) {
  const calls: string[] = [];
  const app = express();
  installHttpMiddleware(app);
  app.use('/api', sessionGate);
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.post('/api/auth/login', (_req, res) => res.json({ ok: true }));
  app.get('/api/auth/login/progress/:id', (_req, res) => res.json({ ok: true }));
  app.get('/api/brand-new-route', (_req, res) => { calls.push('brand-new-route'); res.json({ user: res.locals.user.id }); });
  app.delete('/api/brand-new-route/:id', (_req, res) => { calls.push('delete'); res.json({ ok: true }); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

function seedSession() {
  const userId = `gate-user-${randomUUID()}`;
  const token = randomUUID();
  db.prepare('INSERT INTO users (id, fenix_user_id, name, email, session_ciphertext, demo, created_at) VALUES (?,?,?,?,NULL,0,?)')
    .run(userId, userId, 'Gate', null, new Date().toISOString());
  addSession(token, userId);
  return { userId, headers: { Cookie: `${COOKIE_NAME}=${token}` } };
}

test('a route registered without any auth argument is protected by default', async () => {
  await withApp(async (baseUrl, calls) => {
    const anonymous = await fetch(`${baseUrl}/api/brand-new-route`);
    assert.equal(anonymous.status, 401);
    assert.match(String(anonymous.headers.get('set-cookie')), new RegExp(`${COOKIE_NAME}=;`));
    const anonymousDelete = await fetch(`${baseUrl}/api/brand-new-route/1`, { method: 'DELETE' });
    assert.equal(anonymousDelete.status, 401);
    const forged = await fetch(`${baseUrl}/api/brand-new-route`, { headers: { Cookie: `${COOKIE_NAME}=not-a-session` } });
    assert.equal(forged.status, 401);
    assert.deepEqual(calls, []);

    const { userId, headers } = seedSession();
    const authenticated = await fetch(`${baseUrl}/api/brand-new-route`, { headers });
    assert.equal(authenticated.status, 200);
    assert.deepEqual(await authenticated.json(), { user: userId });
    assert.deepEqual(calls, ['brand-new-route']);
  });
});

test('unknown /api paths and public-looking lookalikes require a session', async () => {
  await withApp(async (baseUrl) => {
    for (const path of ['/api/unknown', '/api/health/extra', '/api/auth/login/progress', '/api/auth/login/progress/a/b']) {
      assert.equal((await fetch(`${baseUrl}${path}`)).status, 401, path);
    }
    assert.equal((await fetch(`${baseUrl}/api/auth/login`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/health`, { method: 'POST' })).status, 401);
  });
});

test('only the declared public routes skip the session gate', async () => {
  assert.deepEqual(
    PUBLIC_API_ROUTES.map((route) => `${route.method} ${route.path.source}`),
    [
      'GET ^\\/api\\/health\\/?$',
      'GET ^\\/api\\/config\\/?$',
      'GET ^\\/api\\/auth\\/login\\/progress\\/[^/]+\\/?$',
      'POST ^\\/api\\/auth\\/login\\/?$',
      'POST ^\\/api\\/auth\\/demo\\/?$',
      'POST ^\\/api\\/auth\\/logout\\/?$'
    ]
  );
  await withApp(async (baseUrl) => {
    assert.equal((await fetch(`${baseUrl}/api/health`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 200);
    assert.equal((await fetch(`${baseUrl}/api/auth/login/progress/abc`)).status, 200);
  });
});
