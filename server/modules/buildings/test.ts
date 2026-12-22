import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { createBuildingsRouter } from './index.js';

 test('GET /buildings returns the building list from the dashboard payload', async () => {
  const user = { id: 'user-test' };
  const buildings = [{ id: 'building-1', reference: 'TEST-1' }];
  const app = express();
  app.use((req, res, next) => {
    res.locals.user = user;
    next();
  });
  app.use('/api', createBuildingsRouter(async (actualUser: typeof user) => {
    assert.equal(actualUser, user);
    return { buildings };
  }));
  const server = app.listen(0);
  try {
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/api/buildings`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { buildings });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
