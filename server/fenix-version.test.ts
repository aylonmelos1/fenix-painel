import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import type { FenixAuthTraceEvent } from './fenix-auth-trace.js';
import {
  FENIX_DETECTED_VERSION_SETTING,
  FENIX_SUPERSEDED_ENV_VERSION_SETTING,
  FenixError,
  clearFenixFrontendDetectionCache,
  detectFenixFrontendVersion,
  getFenixFrontendVersion,
  isExplicitFenixVersionRejection,
  loginFenix,
  promoteFenixFrontendVersion
} from './fenix.js';
import { deleteSetting, getSetting, setSetting } from './store.js';

const BUNDLE_INDEX = '<html><script src="/js/app.a1b2c3d4.js"></script></html>';
const bundleResponse = (version: string) =>
  new Response('window.app={info:{version:"' + version + '"}};', {
    status: 200,
    headers: { 'content-type': 'application/javascript' }
  });
const jsonResponse = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function requestUrl(input: RequestInfo | URL): URL {
  if (typeof input === 'string') return new URL(input);
  return input instanceof URL ? input : new URL(input.url);
}

async function withVersionState(envVersion: string, run: () => Promise<void>) {
  const previousEnv = process.env.FENIX_FRONTEND_VERSION;
  const previousDetected = getSetting(FENIX_DETECTED_VERSION_SETTING);
  const previousSuperseded = getSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING);
  process.env.FENIX_FRONTEND_VERSION = envVersion;
  deleteSetting(FENIX_DETECTED_VERSION_SETTING);
  deleteSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING);
  clearFenixFrontendDetectionCache();
  try {
    await run();
  } finally {
    if (previousEnv === undefined) delete process.env.FENIX_FRONTEND_VERSION;
    else process.env.FENIX_FRONTEND_VERSION = previousEnv;
    if (previousDetected === undefined) deleteSetting(FENIX_DETECTED_VERSION_SETTING);
    else setSetting(FENIX_DETECTED_VERSION_SETTING, previousDetected);
    if (previousSuperseded === undefined) deleteSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING);
    else setSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING, previousSuperseded);
    clearFenixFrontendDetectionCache();
  }
}

async function withFetch(fakeFetch: typeof fetch, run: () => Promise<void>) {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  try {
    await run();
  } finally {
    globalThis.fetch = previousFetch;
  }
}

test('FENIX_FRONTEND_VERSION do ambiente é a versão inicial enviada no login', async () => {
  await withVersionState('2.19.3', async () => {
    assert.equal(getFenixFrontendVersion(), '2.19.3');
    setSetting(FENIX_DETECTED_VERSION_SETTING, '2.20.0');
    assert.equal(getFenixFrontendVersion(), '2.19.3', 'sem marca de superação, o ambiente permanece primário');
    deleteSetting(FENIX_DETECTED_VERSION_SETTING);
    const sentVersions: string[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const path = requestUrl(input).pathname;
      if (path === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (path === '/api/v1/authenticate') {
        sentVersions.push(String(JSON.parse(String(init?.body)).version));
        return jsonResponse({ user: { id: 17 } }, 200);
      }
      return new Response('not found', { status: 404 });
    };
    await withFetch(fakeFetch, async () => {
      const result = await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha');
      assert.equal(result?.user.id, 17);
    });
    assert.deepEqual(sentVersions, ['2.19.3']);
  });
});

test('rejeição de versão exige um novo token hCaptcha antes do próximo login', async () => {
  await withVersionState('2.19.3', async () => {
    const sentVersions: string[] = [];
    const sentCaptchaTokens: string[] = [];
    const traceEvents: FenixAuthTraceEvent[] = [];
    const usedCaptchaTokens = new Set<string>();
    let bundleRequests = 0;
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = requestUrl(input);
      if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (url.pathname === '/api/v1/authenticate') {
        const body = JSON.parse(String(init?.body)) as { version: string; hcaptcha_token: string };
        sentVersions.push(body.version);
        sentCaptchaTokens.push(body.hcaptcha_token);
        if (usedCaptchaTokens.has(body.hcaptcha_token)) {
          return jsonResponse({ message: 'already-seen-response' }, 401);
        }
        usedCaptchaTokens.add(body.hcaptcha_token);
        if (body.version === '2.19.3') return jsonResponse({ errors: { version: ['Versão desatualizada'] } }, 426);
        return jsonResponse({ user: { id: 23 } }, 200);
      }
      if (url.pathname === '/') return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
      if (url.pathname === '/js/app.a1b2c3d4.js') {
        bundleRequests += 1;
        return bundleResponse('2.20.0');
      }
      return new Response('not found', { status: 404 });
    };
    await withFetch(fakeFetch, async () => {
      await assert.rejects(
        loginFenix('fixture@example.invalid', 'synthetic-input-42', 'single-use-captcha-1', undefined, undefined, undefined, {
          onEvent: (event) => traceEvents.push(event)
        }),
        (error) => error instanceof FenixError && error.status === 428
      );
      const result = await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'single-use-captcha-2');
      assert.equal(result?.user.id, 23);
    });
    assert.deepEqual(sentVersions, ['2.19.3', '2.20.0']);
    assert.deepEqual(sentCaptchaTokens, ['single-use-captcha-1', 'single-use-captcha-2']);
    assert.deepEqual(traceEvents.map(({ operation, endpoint, method, status, errorType, responseCategory, retry }) => ({ operation, endpoint, method, status, errorType, responseCategory, retry })), [
      { operation: 'csrf-cookie', endpoint: '/api/v1/csrf-cookie', method: 'GET', status: 204, errorType: null, responseCategory: 'unknown', retry: false },
      { operation: 'authenticate', endpoint: '/api/v1/authenticate', method: 'POST', status: 426, errorType: 'http_error', responseCategory: 'version_rejection', retry: false },
      { operation: 'frontend-index', endpoint: '/', method: 'GET', status: 200, errorType: null, responseCategory: 'unknown', retry: false },
      { operation: 'frontend-bundle', endpoint: '/js/app/[bundle].js', method: 'GET', status: 200, errorType: null, responseCategory: 'unknown', retry: false }
    ]);
    assert.equal(new Set(traceEvents.map((event) => event.correlationId)).size, 1);
    assert.deepEqual(Object.keys(traceEvents[0] ?? {}).sort(), [
      'correlationId', 'durationMs', 'endpoint', 'errorType', 'method', 'operation', 'requestBody',
      'responseCategory', 'retry', 'status', 'timestamp'
    ]);
    assert.ok(traceEvents.every((event) => event.requestBody.emailPresent &&
      event.requestBody.passwordPresent && event.requestBody.hcaptchaTokenPresent &&
      event.requestBody.version === '2.19.3'));
    assert.ok(traceEvents.every((event) => Number.isInteger(event.durationMs) && event.durationMs >= 0));
    assert.ok(traceEvents.every((event) => event.timestamp.endsWith('Z')));
    assert.ok(!JSON.stringify(traceEvents).includes('synthetic-input-42'));
    assert.ok(!JSON.stringify(traceEvents).includes('single-use-captcha-1'));
    assert.equal(bundleRequests, 1);
    assert.equal(getSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING), '2.19.3');
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '2.20.0');
    assert.equal(getFenixFrontendVersion(), '2.20.0');

    clearFenixFrontendDetectionCache();
    assert.equal(getFenixFrontendVersion(), '2.20.0');
    process.env.FENIX_FRONTEND_VERSION = '2.21.0';
    assert.equal(getFenixFrontendVersion(), '2.21.0');
  });
});

test('falhas transitórias não consultam bundle nem marcam a versão do ambiente como superada', async () => {
  await withVersionState('2.19.3', async () => {
    for (const status of [500, 502, 503, 504, 429, 408, 419]) {
      let bundleRequests = 0;
      const fakeFetch: typeof fetch = async (input) => {
        const url = requestUrl(input);
        if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
        if (url.pathname === '/api/v1/authenticate') return jsonResponse({ message: 'falha comum' }, status);
        if (url.pathname === '/' || url.pathname.startsWith('/js/')) bundleRequests += 1;
        return new Response(BUNDLE_INDEX, { status: 200 });
      };
      await withFetch(fakeFetch, async () => {
        const result = await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha');
        assert.equal(result, undefined);
      });
      assert.equal(bundleRequests, 0, 'HTTP ' + status + ' não deve consultar o bundle');
      assert.equal(getSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING), undefined);
      clearFenixFrontendDetectionCache();
    }

    let bundleRequests = 0;
    const timeoutFetch: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (url.pathname === '/api/v1/authenticate') throw new Error('timeout de fixture');
      bundleRequests += 1;
      return new Response(BUNDLE_INDEX, { status: 200 });
    };
    await withFetch(timeoutFetch, async () => {
      await assert.rejects(
        loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha'),
        /timeout de fixture/
      );
    });
    assert.equal(bundleRequests, 0);
    assert.equal(getSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING), undefined);
  });
});

test('classificador exige evidência específica de rejeição de versão', () => {
  assert.equal(isExplicitFenixVersionRejection(401, { message: 'Versão desatualizada' }), true);
  assert.equal(isExplicitFenixVersionRejection(401, { errors: { version: ['Versão desatualizada'] } }), true);
  assert.equal(isExplicitFenixVersionRejection(401, {
    message: 'Credenciais inválidas',
    metadata: { version: '2.20.0' }
  }), false);
  assert.equal(isExplicitFenixVersionRejection(401, { message: 'Atualize sua senha' }), false);
});

async function assertCredential401DoesNotPromoteBundle(body: unknown) {
  await withVersionState('2.19.3', async () => {
    const sentVersions: string[] = [];
    let bundleRequests = 0;
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = requestUrl(input);
      if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (url.pathname === '/api/v1/authenticate') {
        sentVersions.push(String(JSON.parse(String(init?.body)).version));
        return jsonResponse(body, 401);
      }
      if (url.pathname === '/') {
        bundleRequests += 1;
        return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (url.pathname === '/js/app.a1b2c3d4.js') {
        bundleRequests += 1;
        return bundleResponse('2.20.0');
      }
      return new Response('not found', { status: 404 });
    };
    await withFetch(fakeFetch, async () => {
      assert.equal(await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha'), undefined);
    });
    assert.deepEqual(sentVersions, ['2.19.3']);
    assert.equal(bundleRequests, 0, 'credencial inválida não deve consultar nem promover uma versão nova');
    assert.equal(getSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING), undefined);
    assert.equal(getFenixFrontendVersion(), '2.19.3');
  });
}

test('401 de credencial ignora metadado incidental de versão', async () => {
  await assertCredential401DoesNotPromoteBundle({
    message: 'Credenciais inválidas',
    metadata: { version: '2.20.0' }
  });
});

test('401 de credencial ignora mensagem de atualização de senha', async () => {
  await assertCredential401DoesNotPromoteBundle({ message: 'Atualize sua senha' });
});

test('falha ou downgrade do bundle preserva a última versão válida e respeita cooldown', async () => {
  await withVersionState('2.19.3', async () => {
    setSetting(FENIX_DETECTED_VERSION_SETTING, '2.20.0');
    setSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING, '2.19.3');
    clearFenixFrontendDetectionCache();
    assert.equal(getFenixFrontendVersion(), '2.20.0');

    let failedFetchCalls = 0;
    const failed = await detectFenixFrontendVersion({
      forceRefresh: true,
      fetchImpl: (async () => {
        failedFetchCalls += 1;
        throw new Error('bundle indisponível');
      }) as typeof fetch
    });
    assert.equal(failed.version, '2.20.0');
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '2.20.0');
    assert.equal(failedFetchCalls, 1);

    let cooldownFetchCalls = 0;
    const duringCooldown = await detectFenixFrontendVersion({
      forceRefresh: true,
      fetchImpl: (async () => {
        cooldownFetchCalls += 1;
        return new Response(BUNDLE_INDEX, { status: 200 });
      }) as typeof fetch
    });
    assert.equal(duringCooldown.version, '2.20.0');
    assert.equal(cooldownFetchCalls, 0);

    clearFenixFrontendDetectionCache();
    const downgrade = await detectFenixFrontendVersion({
      forceRefresh: true,
      fetchImpl: (async (input) => {
        const url = requestUrl(input);
        if (url.pathname === '/') return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
        return bundleResponse('2.19.3');
      }) as typeof fetch
    });
    assert.equal(downgrade.version, '2.20.0');
    assert.equal(downgrade.source, 'persisted');
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '2.20.0');
  });
});


test('promoção SQLite é lida por um processo novo usando o mesmo banco', async () => {
  await withVersionState('2.19.3', async () => {
    setSetting(FENIX_DETECTED_VERSION_SETTING, '2.19.3');
    assert.equal(promoteFenixFrontendVersion('2.19.3', '2.20.0', 'a1b2c3d4'), true);
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '2.20.0');

    const childVersion = execFileSync(process.execPath, [
      '--import', 'tsx',
      '--input-type=module',
      '-e',
      "import { getFenixFrontendVersion } from './server/fenix-version.ts'; process.stdout.write(getFenixFrontendVersion());"
    ], {
      cwd: process.cwd(),
      env: { ...process.env, FENIX_FRONTEND_VERSION: '2.19.3' },
      encoding: 'utf8'
    });
    assert.equal(childVersion, '2.20.0');
  });
});

test('login recusa bundle HTTP 200 sem versão, preserva a versão válida e aplica cooldown', async () => {
  await withVersionState('2.19.3', async () => {
    setSetting(FENIX_DETECTED_VERSION_SETTING, '2.20.0');
    setSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING, '2.19.3');
    clearFenixFrontendDetectionCache();
    assert.equal(getFenixFrontendVersion(), '2.20.0');

    let indexRequests = 0;
    let bundleRequests = 0;
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = requestUrl(input);
      if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (url.pathname === '/api/v1/authenticate') {
        return jsonResponse({ errors: { version: ['Versão desatualizada'] } }, 426);
      }
      if (url.pathname === '/') {
        indexRequests += 1;
        return new Response('<html><script src="/js/app.badc0ffee.js"></script></html>', {
          status: 200, headers: { 'content-type': 'text/html' }
        });
      }
      if (url.pathname === '/js/app.badc0ffee.js') {
        bundleRequests += 1;
        return new Response('window.app = {};', {
          status: 200, headers: { 'content-type': 'application/javascript' }
        });
      }
      return new Response('not found', { status: 404 });
    };

    await withFetch(fakeFetch, async () => {
      assert.equal(await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha'), undefined);
    });

    assert.equal(indexRequests, 1, 'a rejeição elegível consulta o índice HTTP 200');
    assert.equal(bundleRequests, 1, 'o índice aponta para o bundle HTTP 200 sem versão');
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '2.20.0');
    assert.equal(getSetting(FENIX_SUPERSEDED_ENV_VERSION_SETTING), '2.19.3');
    assert.equal(getFenixFrontendVersion(), '2.20.0');

    let cooldownFetchCalls = 0;
    const duringCooldown = await detectFenixFrontendVersion({
      forceRefresh: true,
      fetchImpl: (async () => {
        cooldownFetchCalls += 1;
        return bundleResponse('2.21.0');
      }) as typeof fetch
    });
    assert.equal(duringCooldown.version, '2.20.0');
    assert.equal(duringCooldown.source, 'persisted');
    assert.equal(cooldownFetchCalls, 0, 'a falha do bundle ativa o cooldown inclusive em forceRefresh');
  });
});
