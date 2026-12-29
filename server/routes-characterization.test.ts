import assert from 'node:assert/strict';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FAKE_FENIX_ORIGIN, startServer, type DiscoveredRoute, type ServerHarness } from './test-support/server-harness.js';
import { assertMatchesSnapshot } from './test-support/snapshot.js';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const snapshotDirectory = join(projectRoot, 'server/__snapshots__');
const STREAMING_ROUTES = new Set(['POST /api/ai/chat', 'POST /api/drafts/ai-assistant/stream']);
const INTEGRATION_TEST_SECRET = 'integration-test-secret-with-at-least-32-bytes';
const EXPECTED_UPSTREAM_ORIGINS = new Set([FAKE_FENIX_ORIGIN, 'https://fenix.cbm.ba.gov.br']);
const PRODUCTION_ONLY_ROUTES = new Set(['GET *']);

type Route = DiscoveredRoute;
type Shape = { path: string; status: number; contentType: string | null; keys: Record<string, string> | string | null };

async function discoverRoutes() {
  const harness = await startServer({ prefix: 'fenix-inventory', production: true, env: { PAINEL_INTEGRATION_SECRET: INTEGRATION_TEST_SECRET } });
  return harness.routes().finally(() => harness.stop());
}

const typeOf = (value: unknown) => value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;

function skipReason(route: Route) {
  if (PRODUCTION_ONLY_ROUTES.has(route.label)) return 'production-only';
  if (STREAMING_ROUTES.has(route.label)) return 'streaming';
  if (route.multipart) return 'multipart';
  return null;
}

function overlaps(a: string, b: string) {
  const left = a.split('/');
  const right = b.split('/');
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const x = left[i];
    const y = right[i];
    if (x === '*' || y === '*') return true;
    if (x === undefined || y === undefined) return false;
    if (x !== y && !x.startsWith(':') && !y.startsWith(':')) return false;
  }
  return true;
}

test('route inventory matches the committed snapshot', async () => {
  const routes = await discoverRoutes();
  assert.ok(routes.length > 100, `Inventário suspeito: ${routes.length} rotas.`);
  const labels = routes.map((route) => route.label);
  assert.equal(new Set(labels).size, labels.length, 'Rota registrada em duplicidade.');
  for (const label of [...STREAMING_ROUTES, ...PRODUCTION_ONLY_ROUTES]) assert.ok(labels.includes(label), `Rota marcada não existe mais: ${label}`);
  assert.equal(labels.at(-1), 'GET *', 'O fallback do SPA precisa ser a última rota registrada.');
  const matchable = routes.filter((route) => !PRODUCTION_ONLY_ROUTES.has(route.label));
  const found: string[] = [];
  matchable.forEach((first, index) => {
    for (const second of matchable.slice(index + 1)) {
      if (first.method === second.method && overlaps(first.path, second.path)) found.push([first.label, second.label].sort().join(' <> '));
    }
  });
  assert.deepEqual(found.sort(), [], 'Duas rotas do mesmo método podem casar o mesmo caminho: a ordem de registro passa a importar.');
  assertMatchesSnapshot(join(snapshotDirectory, 'route-inventory.json'), labels);
});

test('every route keeps its status and response shape', { timeout: 300_000 }, async (t) => {
  const harness: ServerHarness = await startServer({ prefix: 'fenix-routes', env: { PAINEL_INTEGRATION_SECRET: INTEGRATION_TEST_SECRET } });
  t.after(() => harness.stop());
  const routes = await discoverRoutes();

  const userId = harness.seedUser();
  const now = new Date().toISOString();
  const buildingId = 'building-fixture-1';
  const processId = 'technicalproject:7001';
  harness.panelDb.prepare(`INSERT INTO buildings (id,user_id,source_connection_id,remote_id,reference,municipality,address,area,floors,height,payload,updated_at)
    VALUES (?,?,NULL,'5001','Edificio Aurora','SALVADOR','Rua das Flores, 10',1200,4,'15m','{}',?)`).run(buildingId, userId, now);
  harness.panelDb.prepare(`INSERT INTO processes (id,user_id,source_connection_id,remote_id,building_id,protocol,type,status,stage,notified_by,updated_at,payload)
    VALUES (?,?,NULL,'7001',?,'2026/000001','Projeto técnico','Em análise','Análise técnica','',?,'{}')`).run(processId, userId, buildingId, now);
  harness.panelDb.prepare('INSERT INTO notifications (user_id,building_id,process_id,title,message,dedupe_key,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(userId, buildingId, processId, 'Processo atualizado', 'O processo entrou em análise.', 'fixture-1', now);

  const jsonHeaders = { 'Content-Type': 'application/json' };
  const fixtureSession = harness.createSession(userId);
  const createdDraft = await fetch(`${harness.baseUrl}/api/drafts`, {
    method: 'POST',
    headers: { ...fixtureSession.headers, ...jsonHeaders },
    body: JSON.stringify({ name: 'Rascunho de teste', reference_name: 'Edificio Aurora' })
  });
  assert.equal(createdDraft.status, 201);
  const draftId = ((await createdDraft.json()) as { draft: { id: string } }).draft.id;

  const fixtureCounts: Array<[string, string]> = [['/api/buildings', 'buildings'], ['/api/drafts', 'drafts'], ['/api/notifications', 'notifications']];
  for (const [path, key] of fixtureCounts) {
    const response = await fetch(`${harness.baseUrl}${path}`, { headers: fixtureSession.headers });
    assert.equal(response.status, 200, path);
    assert.equal(((await response.json()) as Record<string, unknown[]>)[key]?.length, 1, `${path} deveria listar o dado semeado`);
  }
  const dashboard = await fetch(`${harness.baseUrl}/api/dashboard`, { headers: fixtureSession.headers });
  assert.equal(dashboard.status, 200);
  assert.equal(((await dashboard.json()) as { processes: unknown[] }).processes.length, 1);

  function fillPath(route: Route, useFixtures: boolean) {
    let usedFixture = false;
    const display = route.path.replace(/:(\w+)/g, (_match, name: string) => `{${name}}`);
    const path = route.path.replace(/:(\w+)/g, (_match, name: string) => {
      let value = `missing-${name}`;
      if (useFixtures) {
        if (name === 'buildingId' || (name === 'id' && route.path.startsWith('/api/buildings/'))) value = buildingId;
        else if (name === 'processId') value = processId;
        else if (name === 'id' && route.path.startsWith('/api/drafts/')) value = draftId;
        else if (name === 'id' && route.path.startsWith('/api/notifications/')) value = '1';
        usedFixture ||= value !== `missing-${name}`;
      }
      return encodeURIComponent(value);
    });
    return { path, display: usedFixture ? display : path, usedFixture };
  }

  async function call(route: Route, path: string, headers: Record<string, string>, readBody: boolean) {
    const hasBody = !['GET', 'HEAD', 'DELETE'].includes(route.method);
    const response = await fetch(`${harness.baseUrl}${path}`, {
      method: route.method,
      headers: hasBody ? { ...headers, ...jsonHeaders } : headers,
      body: hasBody ? '{}' : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000)
    });
    if (!readBody) {
      await response.body?.cancel();
      return { response, text: '' };
    }
    return { response, text: await response.text() };
  }

  async function probe(route: Route, path: string, display: string, headers: Record<string, string>): Promise<Shape> {
    const { response, text } = await call(route, path, headers, true);
    const contentType = response.headers.get('content-type');
    let keys: Shape['keys'] = null;
    if (contentType?.includes('application/json')) {
      const body = JSON.parse(text) as unknown;
      keys = typeof body === 'object' && body !== null && !Array.isArray(body)
        ? Object.fromEntries(Object.keys(body).sort().map((key) => [key, typeOf((body as Record<string, unknown>)[key])]))
        : typeOf(body);
    }
    return { path: display, status: response.status, contentType, keys };
  }

  const results = new Map<string, Record<string, unknown>>();
  const active = routes.filter((route) => !skipReason(route));

  for (const route of routes) {
    const reason = skipReason(route);
    if (reason === 'production-only') {
      results.set(route.label, { skip: reason });
      continue;
    }
    const { path } = fillPath(route, false);
    const noSession = (await call(route, path, {}, !reason)).response.status;
    results.set(route.label, reason ? { skip: reason, noSession } : { noSession });
  }

  const sessionPhases = [active.filter((route) => route.method === 'GET'), active.filter((route) => route.method !== 'GET')];
  for (const phase of sessionPhases) {
    for (const route of phase) {
      const { path } = fillPath(route, false);
      const entry = results.get(route.label)!;
      entry.session = await probe(route, path, path, harness.createSession(userId).headers);
      const fixture = route.method === 'GET' ? fillPath(route, true) : null;
      if (fixture?.usedFixture) entry.happy = await probe(route, fixture.path, fixture.display, harness.createSession(userId).headers);
    }
  }

  for (const route of routes.filter((candidate) => skipReason(candidate) && skipReason(candidate) !== 'production-only')) {
    const { path } = fillPath(route, false);
    results.get(route.label)!.session = (await call(route, path, harness.createSession(userId).headers, false)).response.status;
  }

  assert.deepEqual(await harness.violations(), [], 'Houve tentativa de conexão externa real.');
  const upstreamOrigins = [...new Set(harness.upstream.requests.map((request) => request.origin))].sort();

  assert.ok(upstreamOrigins.includes(FAKE_FENIX_ORIGIN), 'O fake do Fênix não recebeu nenhuma chamada.');
  assert.deepEqual(upstreamOrigins.filter((origin) => !EXPECTED_UPSTREAM_ORIGINS.has(origin)), [], 'Origem externa inesperada.');

  assertMatchesSnapshot(join(snapshotDirectory, 'routes.json'), Object.fromEntries(routes.map((route) => [route.label, results.get(route.label)])));
});
