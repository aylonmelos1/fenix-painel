import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyFenixAuthError,
  classifyFenixAuthResponse,
  createFenixAuthTrace,
  sanitizeFenixAuthRequestBody,
  type FenixAuthTraceEvent
} from './fenix-auth-trace.js';

test('auth trace emits only safe request fields and categorical response data', () => {
  const request = {
    email: 'email-sentinel-8f61@example.invalid',
    password: 'password-sentinel-2d15',
    hcaptchaToken: 'hcaptcha-sentinel-7b09',
    version: '2.19.4'
  };
  const requestBody = sanitizeFenixAuthRequestBody(request);
  const events: FenixAuthTraceEvent[] = [];
  const trace = createFenixAuthTrace({ requestBody, onEvent: (event) => events.push(event) });
  const responseBody = {
    errors: { hcaptcha_token: ['upstream-body-sentinel-14c3'] },
    message: 'upstream-message-sentinel-88b2'
  };
  trace.record({
    operation: 'authenticate',
    status: 401,
    errorType: 'http_error',
    responseCategory: classifyFenixAuthResponse(responseBody, false),
    retry: true,
    startedAt: Date.now() - 3
  });

  assert.deepEqual(Object.keys(events[0] ?? {}).sort(), [
    'correlationId', 'durationMs', 'endpoint', 'errorType', 'method', 'operation', 'requestBody',
    'responseCategory', 'retry', 'status', 'timestamp'
  ]);
  assert.equal(events[0]?.operation, 'authenticate');
  assert.equal(events[0]?.endpoint, '/api/v1/authenticate');
  assert.equal(events[0]?.method, 'POST');
  assert.equal(events[0]?.status, 401);
  assert.equal(events[0]?.errorType, 'http_error');
  assert.equal(events[0]?.responseCategory, 'captcha_rejection');
  assert.equal(events[0]?.retry, true);
  assert.deepEqual(events[0]?.requestBody, {
    emailPresent: true,
    passwordPresent: true,
    hcaptchaTokenPresent: true,
    version: '2.19.4'
  });
  assert.ok(events[0]?.durationMs >= 0);
  assert.ok(events[0]?.timestamp.endsWith('Z'));

  const serialized = JSON.stringify(events);
  for (const sentinel of [
    request.email,
    request.password,
    request.hcaptchaToken,
    'upstream-body-sentinel-14c3',
    'upstream-message-sentinel-88b2'
  ]) {
    assert.ok(!serialized.includes(sentinel));
  }

  assert.equal(sanitizeFenixAuthRequestBody({ ...request, version: '2.19.4 password-sentinel' }).version, null);
  assert.equal(classifyFenixAuthResponse({ errors: { version: ['version-body-sentinel'] } }, true), 'version_rejection');
  assert.equal(classifyFenixAuthResponse({ errors: { password: ['credential-body-sentinel'] } }, false), 'credential_rejection');
  assert.equal(classifyFenixAuthResponse({ errors: { email: [], hcaptcha_token: [] } }, false), 'unknown');
  assert.equal(classifyFenixAuthResponse({ message: 'captcha-body-sentinel' }, false), 'unknown');

  assert.equal(classifyFenixAuthError(new DOMException('opaque', 'TimeoutError')), 'timeout');
  assert.equal(classifyFenixAuthError(new TypeError('opaque')), 'network_error');
});
