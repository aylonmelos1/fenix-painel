import { spawn, type ChildProcess } from 'node:child_process';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer, type Server } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SESSION_COOKIE = 'fenix_painel_session';
export const FAKE_FENIX_ORIGIN = 'https://fenix.fake.test';

const guardModule = join(projectRoot, 'server/test-support/upstream-guard.mjs');
const routeDumpModule = join(projectRoot, 'server/test-support/route-dump.mjs');

export type DiscoveredRoute = { method: string; path: string; label: string; multipart: boolean };

export const wait = (milliseconds: number) => new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));

export async function freePort() {
  const server = createNetServer();
  await new Promise<void>((resolveListen, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolveListen));
  const port = (server.address() as { port: number }).port;
  await new Promise<void>((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
  return port;
}

export type UpstreamRequest = { origin: string; method: string; path: string };

export async function startFakeUpstream() {
  const requests: UpstreamRequest[] = [];
  const server: Server = createHttpServer((req, res) => {
    req.resume();
    requests.push({ origin: String(req.headers['x-upstream-origin'] || ''), method: String(req.method), path: String(req.url).split('?')[0] || '' });
    res.writeHead(503, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ message: 'fake upstream unavailable' }));
  });
  await new Promise<void>((resolveListen, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolveListen));
  const port = (server.address() as { port: number }).port;
  return {
    port,
    requests,
    close: () => new Promise<void>((resolveClose) => { server.closeAllConnections(); server.close(() => resolveClose()); })
  };
}

export type SeedUserOptions = { id?: string; fenixUserId?: string; name?: string; email?: string; demo?: boolean };

export type ServerHarness = Awaited<ReturnType<typeof startServer>>;

export async function startServer(options: { prefix: string; env?: NodeJS.ProcessEnv; production?: boolean }) {
  const directory = await mkdtemp(join(tmpdir(), `${options.prefix}-`));
  if (options.production) {
    await mkdir(join(directory, 'dist'));
    await writeFile(join(directory, 'dist', 'index.html'), '<!doctype html>');
  }
  const upstream = await startFakeUpstream();
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const violationsFile = join(directory, 'upstream-violations.log');
  const routeDumpFile = join(directory, 'routes-dump.json');

  const child: ChildProcess = spawn(process.execPath, [join(projectRoot, 'node_modules/tsx/dist/cli.mjs'), join(projectRoot, 'server/index.ts')], {
    cwd: directory,
    env: {
      ...process.env,
      DATA_DIR: join(directory, 'data'),
      PORT: String(port),
      NODE_ENV: options.production ? 'production' : 'test',
      FENIX_BASE_URL: FAKE_FENIX_ORIGIN,
      FENIX_PROXY_TOKEN: 'fake-proxy-token',
      FENIX_FRONTEND_VERSION: '2.19.3',
      FAKE_UPSTREAM_PORT: String(upstream.port),
      UPSTREAM_VIOLATIONS_FILE: violationsFile,
      ROUTE_DUMP_FILE: routeDumpFile,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${pathToFileURL(guardModule).href}`, `--import=${pathToFileURL(routeDumpModule).href}`].filter(Boolean).join(' '),
      ...options.env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let output = '';
  child.stdout!.setEncoding('utf8').on('data', (chunk) => { output += chunk; });
  child.stderr!.setEncoding('utf8').on('data', (chunk) => { output += chunk; });

  let panelDb: Database.Database | undefined;

  async function stop() {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await once(child, 'exit');
    }
    panelDb?.close();
    await upstream.close();
    await rm(directory, { recursive: true, force: true });
  }

  let ready = false;
  for (let attempt = 0; attempt < 150; attempt++) {
    if (child.exitCode !== null) {
      await stop();
      throw new Error(`Painel encerrou inesperadamente.\n${output}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/config`);
      if (response.ok) { ready = true; break; }
    } catch {
      await wait(0);
    }
    await wait(100);
  }
  if (!ready) {
    await stop();
    throw new Error(`Servidor de teste não iniciou a tempo.\n${output}`);
  }

  const db = new Database(join(directory, 'data', 'fenix-painel.sqlite'));
  panelDb = db;
  const encryptionKey = await readFile(join(directory, 'data', '.local-key'));

  function seal(value: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
  }

  function seedUser(user: SeedUserOptions = {}) {
    const fenixUserId = user.fenixUserId ?? '14574';
    const id = user.id ?? `fenix:${fenixUserId}`;
    db.prepare(`INSERT INTO users (id, fenix_user_id, name, email, session_ciphertext, demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`).run(id, fenixUserId, user.name ?? 'Empresa Principal Ltda', user.email ?? 'principal@example.test', seal(JSON.stringify({ cookies: [] })), user.demo ? 1 : 0, new Date().toISOString());
    db.prepare('INSERT INTO user_preferences (user_id, sync_interval_minutes) VALUES (?, 0)').run(id);
    return id;
  }

  function createSession(userId: string, token = randomBytes(16).toString('hex')) {
    const now = new Date().toISOString();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
      createHash('sha256').update(token).digest('hex'),
      userId,
      now,
      new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
    );
    return { token, headers: { Cookie: `${SESSION_COOKIE}=${token}` } };
  }

  async function violations() {
    return existsSync(violationsFile) ? (await readFile(violationsFile, 'utf8')).split('\n').filter(Boolean) : [];
  }

  async function routes(): Promise<DiscoveredRoute[]> {
    const dumped = JSON.parse(await readFile(routeDumpFile, 'utf8')) as Array<Omit<DiscoveredRoute, 'label'>>;
    return dumped.map((route) => ({ ...route, label: `${route.method} ${route.path}` }));
  }

  return { baseUrl, directory, routes, panelDb: db, upstream, seal, seedUser, createSession, violations, output: () => output, stop };
}
