import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyFenixAuthError, createFenixAuthTrace, type FenixAuthTraceEvent } from './fenix-auth-trace.js';

test('auth trace emits only safe categorical fields and preserves retry state', () => {
  const events: FenixAuthTraceEvent[] = [];
  const trace = createFenixAuthTrace((event) => events.push(event));
  trace.record({
    operation: 'authenticate',
    status: 401,
    errorType: 'http_error',
    retry: true,
    startedAt: Date.now() - 3
  });
  assert.deepEqual(Object.keys(events[0] ?? {}).sort(), [
    'correlationId', 'durationMs', 'endpoint', 'errorType', 'method', 'operation', 'retry', 'status', 'timestamp'
  ]);
  assert.equal(events[0]?.operation, 'authenticate');
  assert.equal(events[0]?.endpoint, '/api/v1/authenticate');
  assert.equal(events[0]?.method, 'POST');
  assert.equal(events[0]?.status, 401);
  assert.equal(events[0]?.errorType, 'http_error');
  assert.equal(events[0]?.retry, true);
  assert.ok(events[0]?.durationMs >= 0);
  assert.ok(events[0]?.timestamp.endsWith('Z'));
  assert.equal(classifyFenixAuthError(new DOMException('opaque', 'TimeoutError')), 'timeout');
  assert.equal(classifyFenixAuthError(new TypeError('opaque')), 'network_error');
});
