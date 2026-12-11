import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import Database from 'better-sqlite3';
import express from 'express';
import { migrate } from '../../core/migrations.js';
import { errorHandler } from '../../core/errors.js';
import { createRouter } from './controller.js';
import { createRepository } from './repository.js';
import { cleanMenuTerms, createService, DEFAULT_PROCESS_MENU_FILTERS, parseProcessMenuFilters } from './service.js';

function setup() {
  const db = new Database(':memory:');
  migrate(db);
  const values = new Map<string, string>();
  const service = createService(createRepository(db), {
    get: (key) => values.get(key),
    set: (key, value) => { values.set(key, value); }
  });
  return { db, values, service };
}

const prefs = { syncIntervalMinutes: 60, aiMaxProcesses: 50 };

test('preferences have defaults and validate input', () => {
  const { db, service } = setup();
  db.prepare("INSERT INTO users (id,email,name,created_at) VALUES ('u1','a@b.c','A','2020-01-01')").run();
  const defaults = service.getPreferences('u1');
  assert.equal(typeof defaults.syncIntervalMinutes, 'number');
  assert.throws(() => service.savePreferences('u1', { ...prefs, syncIntervalMinutes: 3 }), /intervalo/);
  assert.throws(() => service.savePreferences('u1', { ...prefs, syncIntervalMinutes: 1441 }), /intervalo/);
  assert.throws(() => service.savePreferences('u1', { ...prefs, aiMaxProcesses: 0 }), /limite de processos/);
  assert.throws(() => service.savePreferences('u1', { ...prefs, aiCustomPrompt: 'x'.repeat(3001) }), /3\.000/);
  assert.throws(() => service.savePreferences('u1', { ...prefs, aiResponsePrompt: 'x'.repeat(5001) }), /5\.000/);
  assert.deepEqual(service.savePreferences('u1', { ...prefs, syncIntervalMinutes: 0, aiDataAccess: false, aiCustomPrompt: 'p' }), { ok: true });
  const saved = service.getPreferences('u1');
  assert.equal(saved.syncIntervalMinutes, 0);
  assert.equal(saved.aiDataAccess, false);
  assert.equal(saved.aiIncludeDocuments, true);
  assert.equal(saved.aiCustomPrompt, 'p');
});

test('renewals: defaults, partial update and bounds', () => {
  const { service, values } = setup();
  assert.deepEqual(service.getRenewals(), { windowMonths: 2, overdueLimitDays: 60 });
  assert.throws(() => service.saveRenewals({}), /Informe/);
  assert.throws(() => service.saveRenewals({ windowMonths: 25 }), /1 e 24/);
  assert.throws(() => service.saveRenewals({ overdueLimitDays: 366 }), /0 e 365/);
  assert.deepEqual(service.saveRenewals({ windowMonths: 6 }), { windowMonths: 6, overdueLimitDays: 60 });
  assert.equal(values.get('renewal_window_months'), '6');
  assert.equal(values.has('renewal_overdue_limit_days'), false);
  assert.deepEqual(service.saveRenewals({ overdueLimitDays: 0 }), { windowMonths: 6, overdueLimitDays: 0 });
});

test('process menu filters: defaults, parsing and validation', () => {
  const { service, values } = setup();
  assert.equal(service.processMenuFiltersFrom(), DEFAULT_PROCESS_MENU_FILTERS);
  assert.equal(parseProcessMenuFilters('{invalid'), DEFAULT_PROCESS_MENU_FILTERS);
  assert.deepEqual(cleanMenuTerms([' a ', 'a', '', 3], []), ['a']);
  assert.deepEqual(cleanMenuTerms('x', ['f']), ['f']);
  assert.throws(() => service.saveProcessMenuFilters(null), /Informe os filtros/);
  const valid = Object.fromEntries(Object.keys(DEFAULT_PROCESS_MENU_FILTERS).map((key) => [key, { typeTerms: ['t'], stageTerms: [], join: 'any' }]));
  assert.throws(() => service.saveProcessMenuFilters({ ...valid, analysis: { typeTerms: [], stageTerms: [], join: 'all' } }), /ao menos um termo/);
  assert.throws(() => service.saveProcessMenuFilters({ ...valid, analysis: { typeTerms: ['t'], stageTerms: [], join: 'x' } }), /inválida para analysis/);
  const result = service.saveProcessMenuFilters(valid);
  assert.equal(result.filters.projects.join, 'any');
  assert.deepEqual(service.processMenuFiltersFrom(values.get('process_menu_filters')).projects.typeTerms, ['t']);
});

test('ai settings: validation, save and delete', () => {
  const { db, service, values } = setup();
  assert.deepEqual(service.getAi(), { configured: false, model: 'gpt-6-astra' });
  assert.throws(() => service.saveAi({ apiKey: 'bad' }), /chave de API OpenAI/);
  assert.deepEqual(service.saveAi({ apiKey: ' sk-1 ', model: 'm1' }), { configured: true, model: 'm1' });
  assert.equal(values.get('openai_api_key'), 'sk-1');
  db.prepare("INSERT INTO settings(key,value_ciphertext,updated_at) VALUES ('openai_api_key','x','t'),('openai_model','y','t'),('other','z','t')").run();
  assert.deepEqual(service.deleteAi(), { configured: false });
  assert.deepEqual(db.prepare('SELECT key FROM settings').all(), [{ key: 'other' }]);
});

test('router wires demo gate and HttpError responses', async (t) => {
  const { service } = setup();
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { res.locals.user = { id: 'u1', demo: req.headers['x-demo'] === '1' }; next(); });
  app.use('/api', createRouter(service));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/settings`;
  const json = { 'Content-Type': 'application/json' };
  const demo = await fetch(`${base}/renewals`, { method: 'PUT', headers: { ...json, 'x-demo': '1' }, body: '{"windowMonths":3}' });
  assert.equal(demo.status, 403);
  const bad = await fetch(`${base}/renewals`, { method: 'PUT', headers: json, body: '{"windowMonths":99}' });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'A janela deve ficar entre 1 e 24 meses.' });
  const ok = await fetch(`${base}/renewals`, { method: 'PUT', headers: json, body: '{"windowMonths":3}' });
  assert.deepEqual(await ok.json(), { windowMonths: 3, overdueLimitDays: 60 });
});
