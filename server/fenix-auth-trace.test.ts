import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyFenixAuthError,
  classifyFenixAuthResponse,
  createFenixAuthTrace,
  sanitizeFenixAuthRequestBody,
  type FenixAuthTraceEvent
} from './fenix-auth-trace.js';

test('auth trace records only sanitized request fields and allowlisted response categories', () => {
  const request = {
    email: 'email-sentinel-8f61@example.invalid',
    password: 'password-sentinel-2d15',
    hcaptchaToken: 'hcaptcha-sentinel-7b09'
  };
  const events: FenixAuthTraceEvent[] = [];
  const trace = createFenixAuthTrace({
    requestBody: sanitizeFenixAuthRequestBody({ ...request, version: null }),
    onEvent: (event) => events.push(event)
  });

  trace.record({
    operation: 'csrf-cookie',
    status: 204,
    errorType: null,
    responseCategory: 'unknown',
    retry: false,
    startedAt: Date.now() - 3
  });
  trace.setVersion('2.19.4');
  const responseBody = {
    hcaptcha_token: ['upstream-body-sentinel-14c3']
  };
  trace.record({
    operation: 'authenticate',
    status: 401,
    errorType: 'http_error',
    responseCategory: classifyFenixAuthResponse(responseBody, false),
    retry: false,
    startedAt: Date.now() - 3
  });
  trace.setVersion('2.20.0');
  trace.record({
    operation: 'authenticate',
    status: 401,
    errorType: 'http_error',
    responseCategory: classifyFenixAuthResponse({ message: 'generic-upstream-marker' }, false),
    retry: true,
    startedAt: Date.now() - 3
  });

  assert.deepEqual(Object.keys(events[0] ?? {}).sort(), [
    'correlationId', 'durationMs', 'endpoint', 'errorType', 'method', 'operation', 'requestBody',
    'responseCategory', 'retry', 'status', 'timestamp'
  ]);
  assert.equal(events.length, 3);
  assert.equal(events[0]?.requestBody.version, null);
  assert.equal(events[1]?.requestBody.version, '2.19.4');
  assert.equal(events[2]?.requestBody.version, '2.20.0');
  assert.equal(events[1]?.responseCategory, 'captcha_rejection');
  assert.equal(events[2]?.responseCategory, 'unknown');
  assert.equal(events[2]?.retry, true);
  assert.deepEqual(events[1]?.requestBody, {
    emailPresent: true,
    passwordPresent: true,
    hcaptchaTokenPresent: true,
    version: '2.19.4'
  });
  assert.ok(events.every((event) => Number.isInteger(event.durationMs) && event.durationMs >= 0));
  assert.ok(events.every((event) => event.timestamp.endsWith('Z')));
  assert.equal(new Set(events.map((event) => event.correlationId)).size, 1);

  const serialized = JSON.stringify(events);
  for (const sentinel of [
    request.email,
    request.password,
    request.hcaptchaToken,
    'upstream-body-sentinel-14c3',
    'generic-upstream-marker'
  ]) {
    assert.equal(serialized.includes(sentinel), false);
  }

  assert.equal(sanitizeFenixAuthRequestBody({ ...request, version: '2.19.4 password-sentinel' }).version, null);
  assert.equal(classifyFenixAuthResponse({ errors: { version: ['version-body-sentinel'] } }, true), 'version_rejection');
  assert.equal(classifyFenixAuthResponse({ errors: { password: ['credential-body-sentinel'] } }, false), 'credential_rejection');
  assert.equal(classifyFenixAuthResponse({ hcaptcha_token: ['captcha-field-sentinel'] }, false), 'captcha_rejection');
  assert.equal(classifyFenixAuthResponse({ password: ['credential-field-sentinel'] }, false), 'credential_rejection');
  assert.equal(classifyFenixAuthResponse({ hcaptcha_token: [], errors: { password: [] } }, false), 'unknown');
  assert.equal(classifyFenixAuthResponse({ errors: { email: [], hcaptcha_token: [] } }, false), 'unknown');
  assert.equal(classifyFenixAuthResponse({ message: 'captcha-body-sentinel' }, false), 'unknown');

  assert.equal(classifyFenixAuthError(new DOMException('opaque', 'TimeoutError')), 'timeout');
  assert.equal(classifyFenixAuthError(new TypeError('opaque')), 'network_error');
});
