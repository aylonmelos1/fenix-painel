import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import express from 'express';
import { FenixError } from '../fenix.js';
import { HttpError, errorHandler } from './errors.js';

async function call(path: string) {
  const app = express();
  app.get('/http', (_req, _res, next) => next(new HttpError(409, 'Conflito.')));
  app.get('/fenix', (_req, _res, next) => next(new FenixError('segredo interno', 404)));
  app.get('/unknown', (_req, _res, next) => next(new Error('segredo interno')));
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    return { status: response.status, type: response.headers.get('content-type') || '', text: await response.text() };
  } finally {
    server.close();
  }
}

test('HttpError vira status e corpo JSON { error }', async () => {
  const result = await call('/http');
  assert.equal(result.status, 409);
  assert.deepEqual(JSON.parse(result.text), { error: 'Conflito.' });
});

test('erros que não são HttpError seguem o tratamento padrão do Express', async () => {
  for (const [path, status] of [['/fenix', 404], ['/unknown', 500]] as const) {
    const result = await call(path);
    assert.equal(result.status, status);
    assert.match(result.type, /text\/html/);
  }
});
