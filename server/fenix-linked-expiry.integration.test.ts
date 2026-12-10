import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import Database from 'better-sqlite3';
import { CookieJar } from 'tough-cookie';
import { test } from 'node:test';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const wait = (milliseconds: number) => new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolveListen, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolveListen));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  return port;
}

test('a linked account whose Fenix session expired stops syncing until reauthentication', { timeout: 120_000 }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'fenix-linked-expiry-'));
  const mockLogFile = join(directory, 'mock-upstream.jsonl');
  const mockModule = join(directory, 'mock-fenix.mjs');
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  await writeFile(mockModule, `
import { appendFileSync } from 'node:fs';
const logFile = ${JSON.stringify(mockLogFile)};
const origin = 'https://fenix.cbm.ba.gov.br';
const originalFetch = globalThis.fetch.bind(globalThis);
const beta = { id: 'fenix-beta', password: 'beta-test-password', name: 'Empresa Beta' };
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== origin) return originalFetch(input, init);
  const method = String(init.method || 'GET').toUpperCase();
  const cookie = new Headers(init.headers).get('cookie') || '';
  const authenticated = /cookiesession1=sess-fenix-beta/.test(cookie);
  if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204, headers: { 'set-cookie': 'XSRF-TOKEN=synthetic-xsrf; Path=/; Secure; SameSite=Lax' } });
  if (url.pathname === '/api/v1/authenticate' && method === 'POST') {
    const body = JSON.parse(String(init.body || '{}'));
    if (body.email !== 'beta@example.test' || body.password !== beta.password || body.hcaptcha_token !== 'synthetic-captcha-token') return json({ message: 'invalid' }, 401);
    return json({ user: { id: beta.id, name: beta.name } }, 200, { 'set-cookie': 'cookiesession1=sess-fenix-beta; Path=/; Secure; HttpOnly; SameSite=Lax' });
  }
  appendFileSync(logFile, JSON.stringify({ path: url.pathname, authenticated }) + '\\n');
  if (!authenticated) return json({ message: 'expired' }, 401);
  if (url.pathname === '/api/v1/detailsRequester') return json({ user: { id: beta.id } });
  if (url.pathname.endsWith('/edifications') || url.pathname === '/api/v1/request' || url.pathname === '/api/v1/technicalproject') return json({ data: [] });
  return json({ message: 'unhandled' }, 404);
};
`, { mode: 0o600 });

  const dataDir = join(directory, 'data');
  const startServer = async () => {
    const child = spawn(process.execPath, [join(projectRoot, 'node_modules/tsx/dist/cli.mjs'), join(projectRoot, 'server/index.ts')], {
      cwd: directory,
      env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), NODE_ENV: 'test', FENIX_BASE_URL: 'https://fenix.cbm.ba.gov.br', FENIX_PROXY_TOKEN: '', NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${mockModule}`].filter(Boolean).join(' ') },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let output = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { output += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { output += chunk; });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (child.exitCode !== null) throw new Error(`Painel de teste encerrou na inicialização.\n${output}`);
      try { if ((await fetch(`${baseUrl}/api/config`)).ok) return child; } catch { await wait(100); }
    }
    throw new Error(`Painel de teste não iniciou.\n${output}`);
  };
  const stopServer = async (child: ChildProcess) => {
    if (child.exitCode === null && child.signalCode === null) { child.kill('SIGTERM'); await once(child, 'exit'); }
  };
  let running: ChildProcess | undefined;
  let db: Database.Database | undefined;
  t.after(async () => {
    if (running) await stopServer(running);
    db?.close();
    await rm(directory, { recursive: true, force: true });
  });

  running = await startServer();
  await stopServer(running);
  db = new Database(join(dataDir, 'fenix-painel.sqlite'));
  const key = await readFile(join(dataDir, '.local-key'));
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(new CookieJar().serializeSync()), 'utf8'), cipher.final()]);
  const expiredJar = [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
  const now = new Date().toISOString();
  const panelToken = randomBytes(32).toString('hex');
  db.prepare(`INSERT INTO users (id,fenix_user_id,name,email,session_ciphertext,demo,created_at) VALUES ('owner','fenix-principal','Empresa Principal','principal@example.test',NULL,0,?)`).run(now);
  db.prepare(`INSERT INTO user_preferences (user_id,sync_interval_minutes) VALUES ('owner',30)`).run();
  db.prepare('INSERT INTO sessions (token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)')
    .run(createHash('sha256').update(panelToken).digest('hex'), 'owner', now, new Date(Date.now() + 48 * 3600_000).toISOString());
  db.prepare(`INSERT INTO users (id,fenix_user_id,name,email,session_ciphertext,demo,created_at) VALUES ('fenix-linked:conn-beta','fenix-beta','Empresa Beta',NULL,?,0,?)`).run(expiredJar, now);
  db.prepare(`INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,status,paused,webhook_enabled,created_at,updated_at)
    VALUES ('conn-beta','owner','fenix-linked:conn-beta','fenix-beta','Cliente Beta','active',0,0,?,?)`).run(now, now);

  const panelDb = db;
  const syncRuns = () => panelDb.prepare("SELECT status FROM sync_runs WHERE user_id='fenix-linked:conn-beta' ORDER BY id").all() as Array<{ status: string }>;
  const connectionStatus = () => (panelDb.prepare("SELECT status FROM fenix_connections WHERE id='conn-beta'").get() as { status: string }).status;
  const upstreamHits = async () => (await readFile(mockLogFile, 'utf8').catch(() => '')).split('\n').filter((line) => line.includes('detailsRequester')).length;
  async function until(predicate: () => boolean, message: string) {
    for (let attempt = 0; attempt < 300; attempt++) {
      if (predicate()) return;
      await wait(100);
    }
    throw new Error(message);
  }

  running = await startServer();
  await until(() => syncRuns().length === 1 && syncRuns()[0]?.status !== 'running', 'a primeira sincronização automática não terminou');
  assert.deepEqual(syncRuns(), [{ status: 'error' }]);
  assert.equal(connectionStatus(), 'reauth_required');
  const hitsAfterExpiry = await upstreamHits();
  assert.ok(hitsAfterExpiry > 0);
  await stopServer(running);

  running = await startServer();
  await wait(12_000);
  assert.equal(syncRuns().length, 1, 'a due cycle must not sync a connection that needs reauthentication');
  assert.equal(await upstreamHits(), hitsAfterExpiry, 'no upstream request for an expired linked connection');

  const reauth = await fetch(`${baseUrl}/api/fenix-connections/conn-beta/reauthenticate`, {
    method: 'POST',
    headers: { cookie: `fenix_painel_session=${panelToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'beta@example.test', password: 'beta-test-password', hcaptchaToken: 'synthetic-captcha-token' })
  });
  assert.equal(reauth.status, 200);
  assert.equal(connectionStatus(), 'active');
  await stopServer(running);

  running = await startServer();
  await until(() => syncRuns().length === 2 && syncRuns()[1]?.status !== 'running', 'a sincronização não voltou após reconectar');
  assert.deepEqual(syncRuns().map((item) => item.status), ['error', 'success']);
  assert.equal(connectionStatus(), 'active');
});
