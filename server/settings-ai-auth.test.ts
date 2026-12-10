import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import Database from 'better-sqlite3';
import { test } from 'node:test';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function freePort() {
  const server = createServer();
  await new Promise<void>((resolveListen, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolveListen));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  return port;
}

const wait = (milliseconds: number) => new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));

test('settings/ai routes require a panel session and leave the key untouched without one', { timeout: 30_000 }, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'fenix-settings-ai-'));
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, [join(projectRoot, 'node_modules/tsx/dist/cli.mjs'), join(projectRoot, 'server/index.ts')], {
    cwd: directory,
    env: { ...process.env, PORT: String(port), NODE_ENV: 'test', FENIX_PROXY_TOKEN: '', DATA_DIR: join(directory, 'data') },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let serverOutput = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => { serverOutput += chunk; });
  child.stderr.setEncoding('utf8').on('data', (chunk) => { serverOutput += chunk; });

  let panelDb: Database.Database | undefined;

  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit');
    }
    panelDb?.close();
    await rm(directory, { recursive: true, force: true });
  });

  let ready = false;
  for (let attempt = 0; attempt < 80; attempt++) {
    if (child.exitCode !== null) throw new Error(`Painel encerrou inesperadamente.\n${serverOutput}`);
    try {
      const response = await fetch(`${baseUrl}/api/config`);
      if (response.ok) { ready = true; break; }
    } catch {
      await wait(0);
    }
    await wait(100);
  }
  assert.ok(ready, `Servidor de teste não iniciou a tempo.\n${serverOutput}`);

  panelDb = new Database(join(directory, 'data', 'fenix-painel.sqlite'));
  const userId = 'fenix:14574';
  const sessionToken = 'test-panel-session-token-settings';
  const now = new Date().toISOString();
  panelDb.prepare(`INSERT INTO users (id, fenix_user_id, name, email, session_ciphertext, demo, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)`).run(userId, '14574', 'Empresa Principal Ltda', 'principal@example.test', 'x', now);
  panelDb.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    createHash('sha256').update(sessionToken).digest('hex'),
    userId,
    now,
    new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
  );
  const auth = { Cookie: `fenix_painel_session=${sessionToken}` };
  const json = { 'Content-Type': 'application/json' };
  const storedKey = () => (panelDb!.prepare("SELECT value_ciphertext AS value FROM settings WHERE key = 'openai_api_key'").get() as { value: string } | undefined)?.value;

  const anonGet = await fetch(`${baseUrl}/api/settings/ai`);
  assert.equal(anonGet.status, 401);

  const anonPut = await fetch(`${baseUrl}/api/settings/ai`, { method: 'PUT', headers: json, body: JSON.stringify({ apiKey: 'sk-attacker', model: 'x' }) });
  assert.equal(anonPut.status, 401);
  assert.equal(storedKey(), undefined);

  const put = await fetch(`${baseUrl}/api/settings/ai`, { method: 'PUT', headers: { ...auth, ...json }, body: JSON.stringify({ apiKey: 'sk-legit', model: 'm1' }) });
  assert.equal(put.status, 200);
  assert.equal(((await put.json()) as any).configured, true);
  const sealed = storedKey();
  assert.ok(sealed);

  const anonOverwrite = await fetch(`${baseUrl}/api/settings/ai`, { method: 'PUT', headers: json, body: JSON.stringify({ apiKey: 'sk-attacker' }) });
  assert.equal(anonOverwrite.status, 401);
  assert.equal(storedKey(), sealed);

  const anonDelete = await fetch(`${baseUrl}/api/settings/ai`, { method: 'DELETE' });
  assert.equal(anonDelete.status, 401);
  assert.equal(storedKey(), sealed);

  const get = await fetch(`${baseUrl}/api/settings/ai`, { headers: auth });
  assert.equal(get.status, 200);
  assert.deepEqual(await get.json(), { configured: true, model: 'm1' });

  const del = await fetch(`${baseUrl}/api/settings/ai`, { method: 'DELETE', headers: auth });
  assert.equal(del.status, 200);
  assert.equal(storedKey(), undefined);
});
