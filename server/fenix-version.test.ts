import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  FENIX_DETECTED_VERSION_SETTING,
  FENIX_FALLBACK_FRONTEND_VERSION,
  FenixError,
  clearFenixFrontendDetectionCache,
  detectFenixFrontendVersion,
  getFenixFrontendVersion,
  isExplicitFenixVersionRejection,
  loginFenix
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
  process.env.FENIX_FRONTEND_VERSION = envVersion;
  deleteSetting(FENIX_DETECTED_VERSION_SETTING);
  clearFenixFrontendDetectionCache();
  try {
    await run();
  } finally {
    if (previousEnv === undefined) delete process.env.FENIX_FRONTEND_VERSION;
    else process.env.FENIX_FRONTEND_VERSION = previousEnv;
    if (previousDetected === undefined) deleteSetting(FENIX_DETECTED_VERSION_SETTING);
    else setSetting(FENIX_DETECTED_VERSION_SETTING, previousDetected);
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

const OFFICIAL_HOST = 'fenix.cbm.ba.gov.br';

test('FENIX_FRONTEND_VERSION só vale como fallback: o primeiro login já envia a versão do bundle em um único POST', async () => {
  await withVersionState('2.19.3', async () => {
    const sentVersions: string[] = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = requestUrl(input);
      if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (url.pathname === '/api/v1/authenticate') {
        sentVersions.push(String(JSON.parse(String(init?.body)).version));
        return jsonResponse({ user: { id: 17 } }, 200);
      }
      if (url.pathname === '/') return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
      if (url.pathname === '/js/app.a1b2c3d4.js') return bundleResponse('3.0.0');
      return new Response('not found', { status: 404 });
    };
    await withFetch(fakeFetch, async () => {
      const result = await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha');
      assert.equal(result?.user.id, 17);
    });
    assert.deepEqual(sentVersions, ['3.0.0']);
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '3.0.0');
  });
});

async function detectWithEnv(baseUrl: string | undefined, token: string | undefined) {
  const saved = [process.env.FENIX_BASE_URL, process.env.FENIX_PROXY_TOKEN];
  if (baseUrl === undefined) delete process.env.FENIX_BASE_URL; else process.env.FENIX_BASE_URL = baseUrl;
  if (token === undefined) delete process.env.FENIX_PROXY_TOKEN; else process.env.FENIX_PROXY_TOKEN = token;
  const requested: Array<{ host: string; proxyKey: string | null }> = [];
  const fakeFetch: typeof fetch = async (input, init) => {
    const url = requestUrl(input);
    requested.push({ host: url.host, proxyKey: new Headers(init?.headers).get('X-Fenix-MCP-Proxy-Key') });
    if (url.pathname === '/') return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
    if (url.pathname === '/js/app.a1b2c3d4.js') return bundleResponse('3.0.0');
    return new Response('not found', { status: 404 });
  };
  try {
    const detected = await detectFenixFrontendVersion({ forceRefresh: true, fetchImpl: fakeFetch });
    return { detected, requested };
  } finally {
    if (saved[0] === undefined) delete process.env.FENIX_BASE_URL; else process.env.FENIX_BASE_URL = saved[0];
    if (saved[1] === undefined) delete process.env.FENIX_PROXY_TOKEN; else process.env.FENIX_PROXY_TOKEN = saved[1];
  }
}

test('com proxy configurado, índice e bundle vêm do proxy com o token e a versão 3.0.0 é detectada', async () => {
  await withVersionState('2.19.3', async () => {
    const { detected, requested } = await detectWithEnv('https://proxy.example.test', 'fixture-proxy-token');
    assert.equal(detected.version, '3.0.0');
    assert.equal(detected.source, 'bundle');
    assert.equal(requested.length, 2);
    assert.deepEqual(requested.filter((entry) => entry.host !== 'proxy.example.test'), []);
    assert.deepEqual(requested.filter((entry) => entry.proxyKey !== 'fixture-proxy-token'), []);
  });
});

test('sem proxy, índice e bundle vêm da origem oficial sem token', async () => {
  await withVersionState('2.19.3', async () => {
    for (const [baseUrl, token] of [[undefined, undefined], ['https://proxy.example.test', undefined], [undefined, 'fixture-proxy-token']] as const) {
      clearFenixFrontendDetectionCache();
      const { detected, requested } = await detectWithEnv(baseUrl, token);
      assert.equal(detected.version, '3.0.0');
      assert.deepEqual(requested.filter((entry) => entry.host !== OFFICIAL_HOST), []);
      assert.deepEqual(requested.filter((entry) => entry.proxyKey !== null), []);
    }
  });
});
test('atualização em segundo plano grava a nova versão quando o bundle muda', async () => {
  await withVersionState('2.19.3', async () => {
    const serving = { version: '2.20.0' };
    const fakeFetch = (async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/') return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
      return bundleResponse(serving.version);
    }) as typeof fetch;
    await detectFenixFrontendVersion({ forceRefresh: true, fetchImpl: fakeFetch });
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '2.20.0');
    assert.equal(getFenixFrontendVersion(), '2.20.0');
    serving.version = '3.0.0';
    await detectFenixFrontendVersion({ forceRefresh: true, fetchImpl: fakeFetch });
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '3.0.0');
    assert.equal(getFenixFrontendVersion(), '3.0.0');
  });
});

test('falha na detecção cai para a última versão gravada, depois o ambiente, depois o fallback', async () => {
  const failing = (async () => { throw new Error('Fênix fora do ar'); }) as typeof fetch;
  await withVersionState('2.19.3', async () => {
    setSetting(FENIX_DETECTED_VERSION_SETTING, '2.20.0');
    assert.equal((await detectFenixFrontendVersion({ forceRefresh: true, fetchImpl: failing })).version, '2.20.0');
    assert.equal(getFenixFrontendVersion(), '2.20.0');

    deleteSetting(FENIX_DETECTED_VERSION_SETTING);
    clearFenixFrontendDetectionCache();
    assert.equal((await detectFenixFrontendVersion({ forceRefresh: true, fetchImpl: failing })).version, '2.19.3');
    assert.equal(getFenixFrontendVersion(), '2.19.3');

    delete process.env.FENIX_FRONTEND_VERSION;
    clearFenixFrontendDetectionCache();
    assert.equal((await detectFenixFrontendVersion({ forceRefresh: true, fetchImpl: failing })).version, FENIX_FALLBACK_FRONTEND_VERSION);
    assert.equal(getFenixFrontendVersion(), FENIX_FALLBACK_FRONTEND_VERSION);
  });
});

test('rejeição de versão devolve 428 com um único POST e o próximo login usa a versão nova', async () => {
  await withVersionState('2.19.3', async () => {
    const serving = { version: '2.20.0' };
    const authenticatePosts: Array<{ version: string; token: string }> = [];
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = requestUrl(input);
      if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (url.pathname === '/api/v1/authenticate') {
        const body = JSON.parse(String(init?.body)) as { version: string; hcaptcha_token: string };
        authenticatePosts.push({ version: body.version, token: body.hcaptcha_token });
        if (body.version !== '2.21.0') return jsonResponse({ errors: { version: ['Versão desatualizada'] } }, 426);
        return jsonResponse({ user: { id: 23 } }, 200);
      }
      if (url.pathname === '/') return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
      if (url.pathname === '/js/app.a1b2c3d4.js') return bundleResponse(serving.version);
      return new Response('not found', { status: 404 });
    };
    await withFetch(fakeFetch, async () => {
      await detectFenixFrontendVersion({ forceRefresh: true });
      serving.version = '2.21.0';
      await assert.rejects(
        loginFenix('fixture@example.invalid', 'synthetic-input-42', 'single-use-captcha-1'),
        (error) => error instanceof FenixError && error.status === 428
      );
      assert.deepEqual(authenticatePosts, [{ version: '2.20.0', token: 'single-use-captcha-1' }]);
      const result = await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'single-use-captcha-2');
      assert.equal(result?.user.id, 23);
    });
    assert.deepEqual(authenticatePosts, [
      { version: '2.20.0', token: 'single-use-captcha-1' },
      { version: '2.21.0', token: 'single-use-captcha-2' }
    ]);
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '2.21.0');
  });
});

test('falhas transitórias só consultam a versão na checagem anterior ao POST, sem renovar depois', async () => {
  await withVersionState('2.19.3', async () => {
    for (const status of [500, 502, 503, 504, 429, 408, 419]) {
      let indexRequests = 0;
      const fakeFetch: typeof fetch = async (input) => {
        const url = requestUrl(input);
        if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
        if (url.pathname === '/api/v1/authenticate') return jsonResponse({ message: 'falha comum' }, status);
        if (url.pathname === '/') indexRequests += 1;
        return new Response(BUNDLE_INDEX, { status: 200 });
      };
      await withFetch(fakeFetch, async () => {
        const result = await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha');
        assert.equal(result, undefined);
      });
      assert.equal(indexRequests, 1, 'HTTP ' + status + ' não deve renovar a versão depois do POST');
      clearFenixFrontendDetectionCache();
    }

    let indexRequests = 0;
    const timeoutFetch: typeof fetch = async (input) => {
      const url = requestUrl(input);
      if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (url.pathname === '/api/v1/authenticate') throw new Error('timeout de fixture');
      if (url.pathname === '/') indexRequests += 1;
      return new Response(BUNDLE_INDEX, { status: 200 });
    };
    await withFetch(timeoutFetch, async () => {
      await assert.rejects(
        loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha'),
        /timeout de fixture/
      );
    });
    assert.equal(indexRequests, 1);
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
    let indexRequests = 0;
    const fakeFetch: typeof fetch = async (input, init) => {
      const url = requestUrl(input);
      if (url.pathname === '/api/v1/csrf-cookie') return new Response(null, { status: 204 });
      if (url.pathname === '/api/v1/authenticate') {
        sentVersions.push(String(JSON.parse(String(init?.body)).version));
        return jsonResponse(body, 401);
      }
      if (url.pathname === '/') {
        indexRequests += 1;
        return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
      }
      if (url.pathname === '/js/app.a1b2c3d4.js') return bundleResponse('2.20.0');
      return new Response('not found', { status: 404 });
    };
    await withFetch(fakeFetch, async () => {
      assert.equal(await loginFenix('fixture@example.invalid', 'synthetic-input-42', 'fixture-captcha'), undefined);
    });
    assert.deepEqual(sentVersions, ['2.20.0']);
    assert.equal(indexRequests, 1, 'credencial inválida não dispara nova consulta nem 428');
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


test('versão detectada gravada no SQLite é lida por um processo novo usando o mesmo banco', async () => {
  await withVersionState('2.19.3', async () => {
    await detectFenixFrontendVersion({
      forceRefresh: true,
      fetchImpl: (async (input) => {
        const url = requestUrl(input);
        if (url.pathname === '/') return new Response(BUNDLE_INDEX, { status: 200, headers: { 'content-type': 'text/html' } });
        return bundleResponse('2.20.0');
      }) as typeof fetch
    });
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

    assert.equal(indexRequests, 1, 'a checagem anterior ao POST consulta o índice HTTP 200');
    assert.equal(bundleRequests, 1, 'o índice aponta para o bundle HTTP 200 sem versão');
    assert.equal(getSetting(FENIX_DETECTED_VERSION_SETTING), '2.20.0');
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
