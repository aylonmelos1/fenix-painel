import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startServer } from './test-support/server-harness.js';

test('settings/ai routes require a panel session and leave the key untouched without one', { timeout: 30_000 }, async (t) => {
  const harness = await startServer({ prefix: 'fenix-settings-ai' });
  t.after(() => harness.stop());
  const { baseUrl, panelDb } = harness;

  const auth = harness.createSession(harness.seedUser()).headers;
  const json = { 'Content-Type': 'application/json' };
  const storedKey = () => (panelDb.prepare("SELECT value_ciphertext AS value FROM settings WHERE key = 'openai_api_key'").get() as { value: string } | undefined)?.value;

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
