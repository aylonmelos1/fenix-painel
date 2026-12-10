import { appendFileSync } from 'node:fs';
import net from 'node:net';

const fakePort = process.env.FAKE_UPSTREAM_PORT;
const violationsFile = process.env.UPSTREAM_VIOLATIONS_FILE;
const loopbackHosts = new Set(['127.0.0.1', 'localhost', '::1']);
const realFetch = globalThis.fetch.bind(globalThis);

globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  const headers = new Headers(init.headers);
  headers.set('x-upstream-origin', url.origin);
  return realFetch(`http://127.0.0.1:${fakePort}${url.pathname}${url.search}`, { ...init, headers });
};

const originalConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const [first, second] = args;
  const options = typeof first === 'object' && first !== null
    ? first
    : typeof first === 'string' ? { path: first } : { port: first, host: typeof second === 'string' ? second : undefined };
  const host = String(options.host || 'localhost');
  if (!options.path && !loopbackHosts.has(host)) {
    appendFileSync(violationsFile, `${host}:${options.port}\n`);
    this.destroy(new Error(`Conexão externa bloqueada nos testes: ${host}`));
    return this;
  }
  return originalConnect.apply(this, args);
};
