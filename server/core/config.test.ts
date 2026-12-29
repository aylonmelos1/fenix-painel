import test from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import {
  OFFICIAL_FENIX_ORIGIN,
  painelIntegrationSecret,
  dataDirPath,
  fenixDetectionTarget,
  fenixFrontendVersionEnv,
  fenixUpstream,
  isFenixUploadSendEnabled,
  isProductionEnv,
  it14ClientSecret,
  serverPort,
  webPushVapid
} from './config.js';

function withEnv(values: Record<string, string | undefined>, run: () => void) {
  const previous: Record<string, string | undefined> = {};
  for (const key of Object.keys(values)) previous[key] = process.env[key];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const noFenixEnv = { FENIX_BASE_URL: undefined, FENIX_PROXY_TOKEN: undefined };

test('defaults when nothing is configured', () => {
  withEnv({ ...noFenixEnv, PORT: undefined, NODE_ENV: undefined, DATA_DIR: undefined, FENIX_FRONTEND_VERSION: undefined, IT14_CLIENT_SECRET: undefined }, () => {
    assert.equal(serverPort(), 3001);
    assert.equal(isProductionEnv(), false);
    assert.equal(dataDirPath(), resolve(join(process.cwd(), 'data')));
    assert.equal(fenixFrontendVersionEnv(), undefined);
    assert.equal(it14ClientSecret(), 'calcrisco-client-secret-v1');
    assert.deepEqual(fenixUpstream(), { origin: OFFICIAL_FENIX_ORIGIN, proxyToken: '' });
    assert.deepEqual(fenixDetectionTarget(), { origin: OFFICIAL_FENIX_ORIGIN, proxyToken: '' });
  });
});

test('integration secret requires at least 32 bytes and is read on every call', () => {
  withEnv({ PAINEL_INTEGRATION_SECRET: undefined }, () => assert.equal(painelIntegrationSecret(), undefined));
  withEnv({ PAINEL_INTEGRATION_SECRET: 'short' }, () => assert.equal(painelIntegrationSecret(), undefined));
  withEnv({ PAINEL_INTEGRATION_SECRET: 'x'.repeat(32) }, () => assert.equal(painelIntegrationSecret(), 'x'.repeat(32)));
});

test('values are read on every call', () => {
  withEnv({ PORT: '4000', NODE_ENV: 'production', DATA_DIR: '/tmp/fenix-config-test' }, () => {
    assert.equal(serverPort(), 4000);
    assert.equal(isProductionEnv(), true);
    assert.equal(dataDirPath(), '/tmp/fenix-config-test');
  });
  withEnv({ PORT: '4001' }, () => assert.equal(serverPort(), 4001));
});

test('fenixUpstream accepts a proxy origin only with a token', () => {
  withEnv({ FENIX_BASE_URL: 'https://proxy.example.com', FENIX_PROXY_TOKEN: 'secret' }, () => {
    assert.deepEqual(fenixUpstream(), { origin: 'https://proxy.example.com', proxyToken: 'secret' });
  });
  withEnv({ FENIX_BASE_URL: 'https://proxy.example.com', FENIX_PROXY_TOKEN: undefined }, () => {
    assert.throws(() => fenixUpstream(), /FENIX_PROXY_TOKEN é obrigatório/);
  });
});

test('fenixUpstream drops the token for the official origin', () => {
  withEnv({ FENIX_BASE_URL: OFFICIAL_FENIX_ORIGIN, FENIX_PROXY_TOKEN: 'ignored' }, () => {
    assert.deepEqual(fenixUpstream(), { origin: OFFICIAL_FENIX_ORIGIN, proxyToken: '' });
  });
});

test('fenixUpstream rejects anything but a bare https origin', () => {
  for (const baseUrl of ['http://proxy.example.com', 'https://proxy.example.com/path', 'https://user:pass@proxy.example.com', 'https://proxy.example.com/?a=1', 'https://proxy.example.com/#x', 'not a url']) {
    withEnv({ FENIX_BASE_URL: baseUrl, FENIX_PROXY_TOKEN: 'secret' }, () => {
      assert.throws(() => fenixUpstream(), Error, baseUrl);
    });
  }
});

test('fenixDetectionTarget never throws and falls back to the official origin', () => {
  withEnv({ FENIX_BASE_URL: 'https://proxy.example.com', FENIX_PROXY_TOKEN: ' secret ' }, () => {
    assert.deepEqual(fenixDetectionTarget(), { origin: 'https://proxy.example.com', proxyToken: 'secret' });
  });
  withEnv({ FENIX_BASE_URL: 'https://proxy.example.com', FENIX_PROXY_TOKEN: undefined }, () => {
    assert.deepEqual(fenixDetectionTarget(), { origin: OFFICIAL_FENIX_ORIGIN, proxyToken: '' });
  });
  withEnv({ FENIX_BASE_URL: 'http://proxy.example.com', FENIX_PROXY_TOKEN: 'secret' }, () => {
    assert.deepEqual(fenixDetectionTarget(), { origin: OFFICIAL_FENIX_ORIGIN, proxyToken: '' });
  });
  withEnv({ FENIX_BASE_URL: 'not a url', FENIX_PROXY_TOKEN: 'secret' }, () => {
    assert.deepEqual(fenixDetectionTarget(), { origin: OFFICIAL_FENIX_ORIGIN, proxyToken: '' });
  });
});

test('webPushVapid needs all three trimmed values', () => {
  const all = { WEB_PUSH_VAPID_SUBJECT: ' mailto:a@b.c ', WEB_PUSH_VAPID_PUBLIC_KEY: 'pub', WEB_PUSH_VAPID_PRIVATE_KEY: 'priv' };
  withEnv(all, () => assert.deepEqual(webPushVapid(), { subject: 'mailto:a@b.c', publicKey: 'pub', privateKey: 'priv' }));
  withEnv({ ...all, WEB_PUSH_VAPID_PRIVATE_KEY: '  ' }, () => assert.equal(webPushVapid(), null));
});

test('isFenixUploadSendEnabled only accepts 1', () => {
  assert.equal(isFenixUploadSendEnabled({ FENIX_UPLOAD_SEND_ENABLED: ' 1 ' } as NodeJS.ProcessEnv), true);
  assert.equal(isFenixUploadSendEnabled({ FENIX_UPLOAD_SEND_ENABLED: 'true' } as NodeJS.ProcessEnv), false);
  withEnv({ FENIX_UPLOAD_SEND_ENABLED: '1' }, () => assert.equal(isFenixUploadSendEnabled(), true));
});
