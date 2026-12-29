import { join, resolve } from 'node:path';

export const OFFICIAL_FENIX_ORIGIN = 'https://fenix.cbm.ba.gov.br';

export type FenixUpstream = { origin: string; proxyToken: string };
export type WebPushVapid = { subject: string; publicKey: string; privateKey: string };

export const serverPort = () => Number(process.env.PORT || 3001);

export const painelIntegrationSecret = () => {
  const secret = process.env.PAINEL_INTEGRATION_SECRET?.trim() || '';
  return Buffer.byteLength(secret, 'utf8') >= 32 ? secret : undefined;
};

export const isProductionEnv = () => process.env.NODE_ENV === 'production';

export const dataDirPath = () => resolve(process.env.DATA_DIR || join(process.cwd(), 'data'));

export function fenixUpstream(): FenixUpstream {
  const baseUrl = process.env.FENIX_BASE_URL;
  const url = new URL(baseUrl || OFFICIAL_FENIX_ORIGIN);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('FENIX_BASE_URL deve ser uma origem HTTPS sem caminho, credenciais ou parâmetros.');
  }
  const origin = url.origin;
  const proxyToken = baseUrl && origin !== OFFICIAL_FENIX_ORIGIN ? process.env.FENIX_PROXY_TOKEN || '' : '';
  if (baseUrl && origin !== OFFICIAL_FENIX_ORIGIN && !proxyToken) {
    throw new Error('FENIX_PROXY_TOKEN é obrigatório quando FENIX_BASE_URL aponta para o proxy Cloudflare.');
  }
  return { origin, proxyToken };
}

export function fenixDetectionTarget(): FenixUpstream {
  const configured = process.env.FENIX_BASE_URL?.trim();
  const proxyToken = process.env.FENIX_PROXY_TOKEN?.trim() ?? '';
  if (configured && proxyToken) {
    try {
      const url = new URL(configured);
      if (url.protocol === 'https:' && url.origin !== OFFICIAL_FENIX_ORIGIN) return { origin: url.origin, proxyToken };
    } catch {}
  }
  return { origin: OFFICIAL_FENIX_ORIGIN, proxyToken: '' };
}

export const fenixFrontendVersionEnv = () => process.env.FENIX_FRONTEND_VERSION?.trim();

export function webPushVapid(): WebPushVapid | null {
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT?.trim() || '';
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim() || '';
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim() || '';
  return subject && publicKey && privateKey ? { subject, publicKey, privateKey } : null;
}

export const it14ClientSecret = () => process.env.IT14_CLIENT_SECRET || 'calcrisco-client-secret-v1';

export function isFenixUploadSendEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return String(env.FENIX_UPLOAD_SEND_ENABLED || '').trim() === '1';
}
