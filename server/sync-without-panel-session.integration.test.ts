import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { createCipheriv, randomBytes } from 'node:crypto';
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

test('automatic sync runs from the stored Fenix session without an active panel session', { timeout: 120_000 }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'fenix-sync-no-panel-'));
  const mockModule = join(directory, 'mock-fenix.mjs');
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  await writeFile(mockModule, `
const origin = 'https://fenix.cbm.ba.gov.br';
const originalFetch = globalThis.fetch.bind(globalThis);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.origin !== origin) return originalFetch(input, init);
  const cookie = new Headers(init.headers).get('cookie') || '';
  const id = /cookiesession1=sess-fenix-main/.test(cookie) ? 'fenix-main'
    : /cookiesession1=sess-fenix-beta/.test(cookie) ? 'fenix-beta' : null;
  if (!id) return json({ message: 'expired' }, 401);
  if (url.pathname === '/api/v1/detailsRequester') return json({ user: { id } });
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
  const sealJar = (cookieValue: string) => {
    const jar = new CookieJar();
    jar.setCookieSync(`cookiesession1=${cookieValue}; Path=/; Secure`, 'https://fenix.cbm.ba.gov.br/');
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(jar.serializeSync()), 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
  };
  const now = new Date().toISOString();
  db.prepare(`INSERT INTO users (id,fenix_user_id,name,email,session_ciphertext,demo,created_at) VALUES ('owner','fenix-main','Empresa Principal','principal@example.test',?,0,?)`).run(sealJar('sess-fenix-main'), now);
  db.prepare(`INSERT INTO user_preferences (user_id,sync_interval_minutes) VALUES ('owner',5)`).run();
  db.prepare(`INSERT INTO users (id,fenix_user_id,name,email,session_ciphertext,demo,created_at,fenix_session_expired) VALUES ('expired','fenix-expired','Conta Expirada','expirada@example.test',?,0,?,1)`).run(sealJar('sess-fenix-main'), now);
  db.prepare(`INSERT INTO user_preferences (user_id,sync_interval_minutes) VALUES ('expired',5)`).run();
  db.prepare(`INSERT INTO users (id,fenix_user_id,name,email,session_ciphertext,demo,created_at) VALUES ('recent-failure','fenix-failure','Conta com Falha','falha@example.test',?,0,?)`).run(sealJar('sess-fenix-main'), now);
  db.prepare(`INSERT INTO user_preferences (user_id,sync_interval_minutes) VALUES ('recent-failure',5)`).run();
  db.prepare(`INSERT INTO sync_runs (user_id,started_at,completed_at,status,message) VALUES ('recent-failure',?,?, 'error','falha recente')`).run(now, now);
  db.prepare(`INSERT INTO users (id,fenix_user_id,name,email,session_ciphertext,demo,created_at) VALUES ('fenix-linked:conn-beta','fenix-beta','Empresa Beta',NULL,?,0,?)`).run(sealJar('sess-fenix-beta'), now);
  db.prepare(`INSERT INTO fenix_connections (id,owner_user_id,data_user_id,fenix_user_id,label,status,paused,webhook_enabled,created_at,updated_at)
    VALUES ('conn-beta','owner','fenix-linked:conn-beta','fenix-beta','Cliente Beta','active',0,0,?,?)`).run(now, now);
  assert.equal((db.prepare('SELECT count(*) AS count FROM sessions').get() as { count: number }).count, 0);

  const panelDb = db;
  const syncRuns = (userId: string) => panelDb.prepare('SELECT status FROM sync_runs WHERE user_id=? ORDER BY id').all(userId) as Array<{ status: string }>;
  async function until(predicate: () => boolean, message: string) {
    for (let attempt = 0; attempt < 300; attempt++) {
      if (predicate()) return;
      await wait(100);
    }
    throw new Error(message);
  }

  running = await startServer();
  await until(
    () => syncRuns('owner').length === 1 && syncRuns('owner')[0]?.status !== 'running'
      && syncRuns('fenix-linked:conn-beta').length === 1 && syncRuns('fenix-linked:conn-beta')[0]?.status !== 'running',
    'a sincronização automática não rodou sem sessão do painel'
  );
  assert.deepEqual(syncRuns('owner'), [{ status: 'success' }]);
  assert.deepEqual(syncRuns('fenix-linked:conn-beta'), [{ status: 'success' }]);
  assert.deepEqual(syncRuns('expired'), []);
  assert.deepEqual(syncRuns('recent-failure'), [{ status: 'error' }]);
});
