import { randomUUID, randomBytes } from 'node:crypto';
import { classifyFenixAuthError, classifyFenixAuthResponse, createFenixAuthTrace, sanitizeFenixAuthRequestBody, type FenixAuthResponseCategory, type FenixAuthTrace, type FenixAuthTraceErrorType, type FenixAuthTraceEvent, type FenixAuthTraceOperation } from './fenix-auth-trace.js';
import { CookieJar } from 'tough-cookie';
import { db, getSetting, seal, unseal } from './store.js';
import { FENIX_FALLBACK_FRONTEND_VERSION, compareSemver, detectFenixFrontendVersion, getFenixFrontendVersion, isExplicitFenixVersionRejection, isValidSemver, promoteFenixFrontendVersion } from './fenix-version.js';
export { FENIX_FALLBACK_FRONTEND_VERSION, FENIX_DETECTED_VERSION_SETTING, FENIX_SUPERSEDED_ENV_VERSION_SETTING, clearFenixFrontendDetectionCache, compareSemver, detectFenixFrontendVersion, getFenixFrontendVersion, isExplicitFenixVersionRejection, isValidSemver, parseFenixBundleHash, parseFenixFrontendVersion, promoteFenixFrontendVersion, readBoundedResponseText, resetFenixFrontendVersionCache } from './fenix-version.js';
import { enqueuePushDelivery } from './push.js';
import { detectProcessChanges, type ProcessSyncState } from './sync-changes.js';
import { deliverWebhookLogged, WEBHOOK_SETTING, type ProcessWebhookDocument, type ProcessWebhookPayload } from './webhook.js';

const OFFICIAL_FENIX_ORIGIN = 'https://fenix.cbm.ba.gov.br';
const FENIX_ORIGIN = (() => {
  const configured = process.env.FENIX_BASE_URL || OFFICIAL_FENIX_ORIGIN;
  const url = new URL(configured);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('FENIX_BASE_URL deve ser uma origem HTTPS sem caminho, credenciais ou parâmetros.');
  }
  return url.origin;
})();
const FENIX_PROXY_TOKEN = process.env.FENIX_BASE_URL && FENIX_ORIGIN !== OFFICIAL_FENIX_ORIGIN
  ? process.env.FENIX_PROXY_TOKEN || '' : '';
if (process.env.FENIX_BASE_URL && FENIX_ORIGIN !== OFFICIAL_FENIX_ORIGIN && !FENIX_PROXY_TOKEN) {
  throw new Error('FENIX_PROXY_TOKEN é obrigatório quando FENIX_BASE_URL aponta para o proxy Cloudflare.');
}
export const HCAPTCHA_SITE_KEY = 'e94868de-18ba-4314-b0ce-c7c84a1440b6';
// Versão do frontend Vue do Fênix. O bundle vivo em 10/11/2026 (`js/app.05d2a1c1.js`,
// `info:{version:"2.19.2"}`) é a fonte primária via detecção anônima do índice público;
// este valor só é usado quando a detecção falha (fallback).
// Versão de fallback e políticas de seleção ficam em server/fenix-version.ts.
// Caminho-base canônico da API. O bundle oficial usa baseURL relativa "api/v1"
// (sem barra inicial); todo relativo resolve sob `api/v1`.
export const FENIX_API_BASE_PATH = '/api/v1';
const REQUEST_TIMEOUT_MS = 25_000;
const FENIX_REQUESTS_PER_MINUTE = 45;
let fenixRequestQueueDepth = 0;

export class FenixError extends Error {
  constructor(message: string, public status?: number, public retryAfterMs?: number, public data?: unknown) { super(message); }
}

function retryAfterMs(response: Response) {
  const value = response.headers.get('retry-after');
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 5 * 60_000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.min(Math.max(0, date - Date.now()), 5 * 60_000) : undefined;
}

async function acquireFenixRequestSlot() {
  let queued = false;
  while (true) {
    const now = Date.now();
    const slot = db.transaction(() => {
      db.prepare('DELETE FROM fenix_request_slots WHERE requested_at <= ?').run(now - 60_000);
      const count = (db.prepare('SELECT COUNT(*) AS count FROM fenix_request_slots').get() as { count: number }).count;
      if (count < FENIX_REQUESTS_PER_MINUTE) {
        db.prepare('INSERT INTO fenix_request_slots (requested_at) VALUES (?)').run(now);
        return { acquired: true, oldest: now };
      }
      return { acquired: false, oldest: (db.prepare('SELECT MIN(requested_at) AS oldest FROM fenix_request_slots').get() as { oldest: number | null }).oldest || now };
    })();
    if (slot.acquired) {
      if (queued) fenixRequestQueueDepth = Math.max(0, fenixRequestQueueDepth - 1);
      return;
    }
    if (!queued) { queued = true; fenixRequestQueueDepth += 1; }
    await new Promise((resolve) => setTimeout(resolve, Math.max(25, 60_000 - (now - slot.oldest))));
  }
}

export function getFenixRequestQueueState() {
  const recentCount = (db.prepare('SELECT COUNT(*) AS count FROM fenix_request_slots WHERE requested_at > ?').get(Date.now() - 60_000) as { count: number }).count;
  return { queued: fenixRequestQueueDepth, recentCount, limitPerMinute: FENIX_REQUESTS_PER_MINUTE };
}

type FenixAuthTraceRequest = {
  trace: FenixAuthTrace;
  operation: FenixAuthTraceOperation;
  retry: boolean;
};

async function fetchBounded(url: URL, init: RequestInit, limit = 1_000_000, traceRequest?: FenixAuthTraceRequest) {
  if (url.origin === FENIX_ORIGIN) await acquireFenixRequestSlot();
  const headers = new Headers(init.headers);
  if (FENIX_PROXY_TOKEN && url.origin === FENIX_ORIGIN) headers.set('X-Fenix-MCP-Proxy-Key', FENIX_PROXY_TOKEN);
  const startedAt = Date.now();
  let status: number | null = null;
  let errorType: FenixAuthTraceErrorType | null = null;
  let responseCategory: FenixAuthResponseCategory = 'unknown';
  try {
    const response = await fetch(url, { ...init, headers, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS), redirect: 'manual' });
    status = response.status;
    const text = await response.text();
    if (Buffer.byteLength(text) > limit) {
      errorType = 'response_limit';
      throw new FenixError('A resposta do Fênix excedeu o limite aceito.', response.status);
    }
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text.slice(0, 200); }
    if (traceRequest?.operation === 'authenticate' && !response.ok) {
      responseCategory = classifyFenixAuthResponse(body, isExplicitFenixVersionRejection(response.status, body));
    }
    if (!response.ok) errorType = 'http_error';
    return { response, body };
  } catch (error) {
    if (!errorType) errorType = status === null ? classifyFenixAuthError(error) : 'response_error';
    throw error;
  } finally {
    traceRequest?.trace.record({
      operation: traceRequest.operation,
      status,
      errorType,
      responseCategory,
      retry: traceRequest.retry,
      startedAt
    });
  }
}

async function storeCookies(response: Response, url: string, jar: CookieJar) {
  await Promise.all(response.headers.getSetCookie().map((cookie) => jar.setCookie(cookie, url, { ignoreError: true })));
}

function xsrf(jar: CookieJar, url: string) {
  const cookie = jar.getCookiesSync(url).find((item) => item.key.toLowerCase() === 'xsrf-token');
  if (!cookie) return undefined;
  try { return decodeURIComponent(cookie.value); } catch { return cookie.value; }
}

// Normaliza um caminho de API para a forma canônica `/api/v1/...`.
// Aceita a forma relativa do bundle ("api/v1/..."), a forma absoluta com barra,
// relativos nus ("solicitacoes/...", resolvidos sob `api/v1` como o bundle faz)
// e URLs absolutas sob a origem do Fênix. Lança FenixError fora de `api/v1`.
export function normalizeFenixApiPath(path: string): string {
  const raw = String(path ?? '').trim();
  if (!raw) throw new FenixError('Rota fora da API autorizada do Fênix.');
  let pathname = raw;
  let search = '';
  let explicit = raw.startsWith('/');
  if (/^https?:\/\//i.test(raw)) {
    const parsed = new URL(raw);
    if (parsed.origin !== FENIX_ORIGIN) throw new FenixError('Rota fora da API autorizada do Fênix.');
    pathname = parsed.pathname;
    search = parsed.search;
    explicit = true;
  } else {
    const queryIndex = raw.indexOf('?');
    if (queryIndex >= 0) {
      pathname = raw.slice(0, queryIndex);
      search = raw.slice(queryIndex);
    }
  }
  pathname = `/${pathname.replace(/^\/+/, '').replace(/\/{2,}/g, '/')}`;
  if (pathname === '/api/v1' || pathname === '/api/v1/') return `/api/v1/${search ? search : ''}`.replace(/\?$/, '');
  if (!pathname.startsWith('/api/v1/')) {
    // Caminho absoluto fora de `api/v1` continua proibido (falha rápida);
    // relativo sem barra (forma do bundle) resolve sob `api/v1`.
    if (explicit) throw new FenixError('Rota fora da API autorizada do Fênix.');
    pathname = `/api/v1/${pathname.replace(/^\/+/, '')}`;
  }
  return `${pathname}${search}`;
}

export async function loginFenix(
  email: string,
  password: string,
  hcaptchaToken: string,
  onProgress?: (stage: number) => void,
  onRejected?: (upstreamStatus: number, responseOk: boolean) => void,
  versionOverride?: string,
  diagnostics?: { enabled?: boolean; onEvent?: (event: FenixAuthTraceEvent) => void }
) {
  if (!email || !password || !hcaptchaToken) throw new FenixError('Informe usuário, senha e conclua o hCaptcha.');
  const authTrace = diagnostics?.enabled || diagnostics?.onEvent
    ? createFenixAuthTrace({
        requestBody: sanitizeFenixAuthRequestBody({ email, password, hcaptchaToken, version: null }),
        onEvent: diagnostics?.onEvent
      })
    : undefined;
  onProgress?.(0);
  const jar = new CookieJar();
  const csrfUrl = new URL('/api/v1/csrf-cookie', FENIX_ORIGIN);
  const csrf = await fetchBounded(csrfUrl, {
    method: 'GET', headers: { Accept: 'application/json', Origin: FENIX_ORIGIN, Referer: FENIX_ORIGIN + '/' }
  }, 1_000_000, authTrace ? { trace: authTrace, operation: 'csrf-cookie', retry: false } : undefined);
  await storeCookies(csrf.response, csrfUrl.toString(), jar);
  if (!csrf.response.ok && csrf.response.status !== 204) throw new FenixError('Não foi possível iniciar uma sessão no Fênix.', csrf.response.status);
  onProgress?.(1);

  const loginUrl = new URL('/api/v1/authenticate', FENIX_ORIGIN);
  const headers: Record<string, string> = {
    Accept: 'application/json', 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest',
    Origin: FENIX_ORIGIN, Referer: FENIX_ORIGIN + '/', Cookie: jar.getCookieStringSync(loginUrl.toString())
  };
  const csrfToken = xsrf(jar, loginUrl.toString());
  if (csrfToken) headers['X-XSRF-TOKEN'] = csrfToken;
  onProgress?.(2);
  onProgress?.(3);

  const frontendVersion = isValidSemver(versionOverride) ? versionOverride.trim() : getFenixFrontendVersion();
  const postLogin = async (version: string, retry: boolean) => {
    authTrace?.setVersion(version);
    const result = await fetchBounded(loginUrl, {
      method: 'POST', headers,
      body: JSON.stringify({ email, password, version, hcaptcha_token: hcaptchaToken })
    }, 1_000_000, authTrace ? { trace: authTrace, operation: 'authenticate', retry } : undefined);
    await storeCookies(result.response, loginUrl.toString(), jar);
    return result;
  };

  let result = await postLogin(frontendVersion, false);
  let payload = result.body as any;
  let user = payload?.user ?? payload?.data?.user;
  const status = result.response.status;
  if ((!result.response.ok || !user?.id) && [400, 401, 403, 409, 412, 422, 426].includes(status)) {
    const explicitRejection = isExplicitFenixVersionRejection(status, payload);
    const detected = await detectFenixFrontendVersion({ forceRefresh: true, authTrace });
    const differentOrNewer = explicitRejection
      ? detected.version !== frontendVersion
      : compareSemver(detected.version, frontendVersion) > 0;
    if (detected.source === 'bundle' && isValidSemver(detected.version) &&
        compareSemver(detected.version, FENIX_FALLBACK_FRONTEND_VERSION) >= 0 &&
        compareSemver(detected.version, frontendVersion) >= 0 && differentOrNewer &&
        promoteFenixFrontendVersion(frontendVersion, detected.version, detected.bundleHash)) {
      result = await postLogin(detected.version, true);
      payload = result.body as any;
      user = payload?.user ?? payload?.data?.user;
    }
  }

  if (!result.response.ok || !user?.id) {
    onRejected?.(result.response.status, result.response.ok);
    return undefined;
  }
  onProgress?.(4);
  return { jar, user };
}
export class FenixClient {
  constructor(private jar: CookieJar) {}

  async get(path: string, query: Record<string, string | number> = {}) {
    const url = new URL(normalizeFenixApiPath(path), FENIX_ORIGIN);
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
    const result = await fetchBounded(url, {
      method: 'GET', headers: {
        Accept: 'application/json', Origin: FENIX_ORIGIN, Referer: `${FENIX_ORIGIN}/`,
        Cookie: this.jar.getCookieStringSync(url.toString()), 'X-Requested-With': 'XMLHttpRequest'
      }
    });
    await storeCookies(result.response, url.toString(), this.jar);
    if (!result.response.ok) throw new FenixError(`Consulta ao Fênix retornou HTTP ${result.response.status}.`, result.response.status, retryAfterMs(result.response), result.body);
    return result.body;
  }

  async post(path: string, body: Record<string, unknown>) {
    const url = new URL(normalizeFenixApiPath(path), FENIX_ORIGIN);
    const headers: Record<string, string> = {
      Accept: 'application/json', 'Content-Type': 'application/json', Origin: FENIX_ORIGIN,
      Referer: `${FENIX_ORIGIN}/`, Cookie: this.jar.getCookieStringSync(url.toString()),
      'X-Requested-With': 'XMLHttpRequest'
    };
    const token = xsrf(this.jar, url.toString());
    if (token) headers['X-XSRF-TOKEN'] = token;
    const result = await fetchBounded(url, { method: 'POST', headers, body: JSON.stringify(body) }, 5_000_000);
    await storeCookies(result.response, url.toString(), this.jar);
    if (!result.response.ok) throw new FenixError(`Solicitação ao Fênix retornou HTTP ${result.response.status}.`, result.response.status, undefined, result.body);
    return result.body;
  }

  async put(path: string, body: Record<string, unknown>) {
    const url = new URL(normalizeFenixApiPath(path), FENIX_ORIGIN);
    const headers: Record<string, string> = {
      Accept: 'application/json', 'Content-Type': 'application/json', Origin: FENIX_ORIGIN,
      Referer: `${FENIX_ORIGIN}/`, Cookie: this.jar.getCookieStringSync(url.toString()),
      'X-Requested-With': 'XMLHttpRequest'
    };
    const token = xsrf(this.jar, url.toString());
    if (token) headers['X-XSRF-TOKEN'] = token;
    const result = await fetchBounded(url, { method: 'PUT', headers, body: JSON.stringify(body) }, 5_000_000);
    await storeCookies(result.response, url.toString(), this.jar);
    if (!result.response.ok) throw new FenixError(`Atualização no Fênix retornou HTTP ${result.response.status}.`, result.response.status, retryAfterMs(result.response), result.body);
    return result.body;
  }

  async postFormData(path: string, fields: Record<string, string | number | boolean | null | undefined>) {
    const url = new URL(normalizeFenixApiPath(path), FENIX_ORIGIN);
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) {
      if (v !== null && v !== undefined) form.append(k, String(v));
    }
    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
      Origin: FENIX_ORIGIN,
      Referer: `${FENIX_ORIGIN}/`,
      Cookie: this.jar.getCookieStringSync(url.toString()),
      'X-Requested-With': 'XMLHttpRequest'
    };
    const token = xsrf(this.jar, url.toString());
    if (token) headers['X-XSRF-TOKEN'] = token;
    const result = await fetchBounded(url, { method: 'POST', headers, body: form }, 5_000_000);
    await storeCookies(result.response, url.toString(), this.jar);
    if (!result.response.ok) throw new FenixError(`Solicitação ao Fênix retornou HTTP ${result.response.status}.`, result.response.status, undefined, result.body);
    return result.body;
  }
}

type TechnicalProjectEvent = { label: string; date?: string; done?: boolean; current?: boolean };
type TechnicalProjectProfile = { address: string; use: string; totalArea: number | null; buildingArea: number | null; areaToBeBuilt: number | null; floors: number | null; height: string; validUntil: string; technicalFacts: Array<{ label: string; value: string }> };
const projectDetailsCache = new Map<string, { expiresAt: number; requestId: string; timeline: TechnicalProjectEvent[]; profile: TechnicalProjectProfile }>();
type TechnicalCertificateInfo = { filename: string; size: number };
const certificateInfoCache = new Map<string, { expiresAt: number; info: TechnicalCertificateInfo | null }>();

export async function fenixClientForUser(userId: string) {
  const user = db.prepare('SELECT session_ciphertext FROM users WHERE id = ? AND demo = 0').get(userId) as { session_ciphertext: string | null } | undefined;
  if (!user?.session_ciphertext) throw new FenixError('Sessão Fênix não encontrada.');
  return new FenixClient(CookieJar.deserializeSync(JSON.parse(unseal(user.session_ciphertext))));
}

async function technicalProjectDetails(userId: string, projectId: string, forceRefresh = false) {
  const cacheKey = `${userId}:${projectId}`;
  const cached = projectDetailsCache.get(cacheKey);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) return cached;
  const client = await fenixClientForUser(userId);
  const response = await client.get(`/api/v1/projetos-tecnicos/${encodeURIComponent(projectId)}`) as any;
  const detail = response?.data ?? response;
  const rows = Array.isArray(detail?.status_projeto_tecnico) ? detail.status_projeto_tecnico : [];
  const currentStatusId = String(detail?.status_atual?.status_id ?? '');
  const timeline = rows.map((row: any) => {
    const date = String(first(row, ['data_inicial', 'created_at'], ''));
    const endDate = first(row, ['data_final'], '');
    const statusId = String(first(row, ['status_id'], ''));
    return {
      label: cleanLabel(first(row, ['status.status', 'status.nome', 'status.name'], 'Etapa do processo')),
      date,
      done: Boolean(endDate),
      current: Boolean(currentStatusId && statusId === currentStatusId) || (!currentStatusId && !endDate),
      _sort: Date.parse(date) || 0
    };
  }).sort((a: any, b: any) => a._sort - b._sort).map(({ _sort, ...item }: any) => item);
  const useParts = Array.isArray(detail?.occupation_division_technical_projects) ? detail.occupation_division_technical_projects.map((item: any) =>
    first(item, ['occupation.occupation_use', 'occupation.group.name', 'occupation.group.nome', 'occupation.group'])
  ).filter((value: unknown) => (typeof value === 'string' || typeof value === 'number') && !/^nenhuma ocupação$/i.test(String(value).trim())) : [];
  const directUse = first(detail, ['instituicao.atividade_economica', 'institution.activity_economica', 'activity_economica', 'uso'], '');
  const projectAddress = first(detail, ['edification.address'], {}) || {};
  const address = [
    first(projectAddress, ['public_place', 'logradouro']),
    first(projectAddress, ['number', 'numero']),
    first(projectAddress, ['complement', 'complemento']),
    first(projectAddress, ['district', 'bairro'])
  ].filter(Boolean).map(cleanLabel).join(', ');
  const numeric = (keys: string[]) => {
    const value = Number(first(detail, keys, ''));
    return Number.isFinite(value) && value > 0 ? value : null;
  };
  const profile: TechnicalProjectProfile = {
    address,
    use: cleanLabel(useParts.length ? [...new Set(useParts)].join(' · ') : directUse),
    totalArea: numeric(['edification.total_area', 'total_area', 'area_total']),
    buildingArea: numeric(['edification.building_area', 'building_area', 'area_construida']),
    areaToBeBuilt: numeric(['edification.area_to_be_built', 'area_to_be_built', 'area_construir']),
    floors: numeric(['edification.number_floors', 'number_floors', 'numberFloors', 'pavimentos']),
    height: cleanLabel(first(detail, ['edification.height', 'height'], '')),
    validUntil: cleanLabel(first(detail, ['valid_until', 'valid_until_date', 'validade_acp', 'data_validade_acp', 'certificate.valid_until', 'certificado.data_validade', 'acp.valid_until'], '')),
    technicalFacts: [
      ['Tipo de projeto', ['tipo_projeto.sigla', 'tipo_projeto.nome', 'tipoProjeto.sigla', 'tipoProjeto.nome', 'project_type.name', 'tipo_projeto_id']],
      ['Número do projeto', ['num_projeto', 'n_projeto', 'numero_projeto']],
      ['Responsável técnico', ['technical.name', 'responsavel_tecnico.name', 'responsavelTecnico.name']],
      ['Registro profissional', ['technical.crea_cau', 'responsavel_tecnico.crea_cau', 'responsavelTecnico.crea_cau']],
      ['Risco', ['institution.risco', 'instituicao.risco', 'risco']],
      ['Ocupação / divisão', ['occupation_division_technical_projects.0.occupation.occupation_use', 'occupation_division_technical_projects.0.division.division_use']]
    ].map(([label, keys]) => ({ label: String(label), value: cleanLabel(first(detail, keys as string[], '')) }))
      .filter((fact) => fact.value && fact.value !== '[object Object]')
  };
  const snapshot = { expiresAt: Date.now() + 10 * 60_000, requestId: String(detail?.solicitacao_atual?.id ?? ''), timeline, profile };
  projectDetailsCache.set(cacheKey, snapshot);
  if (projectDetailsCache.size > 500) {
    for (const [key, item] of projectDetailsCache) if (item.expiresAt <= Date.now()) projectDetailsCache.delete(key);
    if (projectDetailsCache.size > 500) projectDetailsCache.delete(projectDetailsCache.keys().next().value!);
  }
  return snapshot;
}

export async function getTechnicalProjectTimeline(userId: string, projectId: string): Promise<TechnicalProjectEvent[]> {
  return (await technicalProjectDetails(userId, projectId)).timeline;
}

export async function refreshTechnicalProjectDetails(userId: string, projectId: string) {
  const { timeline, profile } = await technicalProjectDetails(userId, projectId, true);
  return { timeline, profile };
}

export async function getTechnicalProjectBuildingProfile(userId: string, projectId: string): Promise<TechnicalProjectProfile> {
  return (await technicalProjectDetails(userId, projectId)).profile;
}

export async function getFenixEdificationProfile(userId: string, buildingId: string) {
  const client = await fenixClientForUser(userId);
  const response = await client.get(`/api/v1/edifications/${encodeURIComponent(buildingId)}`) as any;
  const root = response?.data?.edification ?? response?.data ?? response;
  const address = first(root, ['address'], {}) || {};
  const street = cleanLabel(first(address, ['public_place', 'logradouro'], ''));
  const number = cleanLabel(first(address, ['number', 'numero'], ''));
  const complement = cleanLabel(first(address, ['complement', 'complemento'], ''));
  const district = cleanLabel(first(address, ['district', 'bairro'], ''));
  const useParts = Array.isArray(root?.occupationsDivisions) ? root.occupationsDivisions.flatMap((item: any) => [
    first(item, ['occupation_group.name', 'occupation_group.nome', 'occupation_group_name', 'occupation_group']),
    first(item, ['division_group.name', 'division_group.nome', 'division_group_name', 'division_group'])
  ]).filter((value: unknown) => typeof value === 'string' || typeof value === 'number') : [];
  const directUse = first(root, ['institution.activity_economica', 'activity_economica', 'uso'], '');
  const useName = cleanLabel(typeof directUse === 'string' || typeof directUse === 'number' ? directUse : useParts.join(' · '));
  const value = (keys: string[]) => {
    const parsed = Number(first(root, keys, ''));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };
  return {
    address: [street, number, complement, district].filter(Boolean).join(', '),
    use: useName,
    totalArea: value(['total_area', 'area_total']),
    buildingArea: value(['building_area', 'area_construida']),
    areaToBeBuilt: value(['area_to_be_built', 'area_construir']),
    floors: value(['number_floors', 'numberFloors', 'pavimentos']),
    height: cleanLabel(first(root, ['height'], ''))
  };
}

export async function getFenixRequestCertificate(userId: string, requestId: string | number, projectIdForCache?: string) {
  const idNum = Number(requestId);
  if (!Number.isFinite(idNum) || idNum <= 0) throw new FenixError('Identificador de solicitação inválido.', 404);
  const client = await fenixClientForUser(userId);
  let payload: any = null;
  let encoded = '';
  let providedName = '';

  // 1. Tenta endpoint padrão de certificado de aprovação
  try {
    const response = await client.get(`/api/v1/solicitacoes/${encodeURIComponent(String(requestId))}/certificados/aprovacao`) as any;
    payload = response?.data ?? response;
    encoded = String(payload?.arquivo ?? '');
    providedName = String(payload?.nome || payload?.nome_arquivo || 'certificado-de-aprovacao.pdf');
  } catch {
    // Falha no endpoint padrão de certificado; tenta fallback via /api/v1/request/download (Nuvem Vinho oficial)
  }

  // 2. Se não obteve arquivo válido, tenta fallback oficial via POST /api/v1/request/download
  if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    try {
      const fallbackResp = await client.post('/api/v1/request/download', {
        solicitacao_id: idNum,
        tipo_documento: null
      }) as any;
      payload = fallbackResp?.data ?? fallbackResp;
      encoded = String(payload?.arquivo ?? '');
      providedName = String(payload?.nome_arquivo || payload?.nome || 'certificado-de-aprovacao.pdf');
    } catch {
      // Rejeição nos dois
    }
  }

  if (!encoded || encoded.length > 5_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new FenixError('O Fênix não retornou um arquivo de certificado válido.', 404);
  }
  const content = Buffer.from(encoded, 'base64');
  if (!content.length || content.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new FenixError('O arquivo retornado pelo Fênix não é um certificado PDF válido.', 502);
  }
  const cleanName = providedName.split(/[\\/]/).pop() || 'certificado-de-aprovacao.pdf';
  const filename = cleanName.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120).replace(/\.+$/, '') || 'certificado-de-aprovacao.pdf';
  const safeFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  const info = { filename: safeFilename, size: content.length };
  if (projectIdForCache) {
    certificateInfoCache.set(`${userId}:${projectIdForCache}`, { expiresAt: Date.now() + 10 * 60_000, info });
  }
  return { ...info, content };
}

export async function getTechnicalProjectCertificate(userId: string, projectId: string) {
  const detail = await technicalProjectDetails(userId, projectId);
  if (!detail.requestId) throw new FenixError('O projeto não possui uma solicitação atual para consultar o certificado.', 404);
  return getFenixRequestCertificate(userId, detail.requestId, projectId);
}

export async function downloadFenixProtocolReport(userId: string, requestId: string | number) {
  const idNum = Number(requestId);
  if (!Number.isFinite(idNum) || idNum <= 0) throw new FenixError('Identificador de solicitação inválido.', 404);
  const client = await fenixClientForUser(userId);
  const response = await client.postFormData('/api/v1/gerarRelatorioProtocoloSolicitacao', {
    solicitacao_id: idNum
  }) as any;
  const payload = response?.data ?? response;
  const encoded = String(payload?.arquivo ?? '');
  if (!encoded || encoded.length > 5_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new FenixError('O Fênix não retornou um relatório de protocolo disponível para esta solicitação.', 404);
  }
  const content = Buffer.from(encoded, 'base64');
  if (!content.length || content.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new FenixError('O arquivo de protocolo retornado pelo Fênix não é um PDF válido.', 502);
  }
  const providedName = String(payload?.nome_arquivo || `protocolo-${requestId}.pdf`).split(/[\\/]/).pop() || `protocolo-${requestId}.pdf`;
  const filename = providedName.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120).replace(/\.+$/, '') || `protocolo-${requestId}.pdf`;
  const safeFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  return { filename: safeFilename, size: content.length, content };
}

export async function getTechnicalProjectCertificateInfo(userId: string, projectId: string): Promise<TechnicalCertificateInfo | null> {
  const cacheKey = `${userId}:${projectId}`;
  const cached = certificateInfoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.info;
  try {
    const { filename, size } = await getTechnicalProjectCertificate(userId, projectId);
    return { filename, size };
  } catch (error) {
    if (error instanceof FenixError && error.status === 404) certificateInfoCache.set(cacheKey, { expiresAt: Date.now() + 2 * 60_000, info: null });
    throw error;
  }
}

const protocolInfoCache = new Map<string, { expiresAt: number; info: TechnicalCertificateInfo | null }>();

export async function getTechnicalProjectProtocolReceipt(userId: string, projectId: string) {
  const detail = await technicalProjectDetails(userId, projectId);
  if (!detail.requestId) throw new FenixError('O projeto não possui uma solicitação atual para consultar o comprovante de protocolo.', 404);
  const response = await (await fenixClientForUser(userId)).get(`/api/v1/solicitacoes/${encodeURIComponent(detail.requestId)}/certificados/protocolo`) as any;
  const payload = response?.data ?? response;
  const encoded = String(payload?.arquivo ?? '');
  if (!encoded || encoded.length > 950_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw new FenixError('O Fênix não retornou um comprovante de protocolo válido.', 404);
  const content = Buffer.from(encoded, 'base64');
  if (!content.length || content.subarray(0, 5).toString('ascii') !== '%PDF-') throw new FenixError('O arquivo retornado pelo Fênix não é um PDF válido.', 502);
  const providedName = String(payload?.nome || 'comprovante-de-protocolo.pdf').split(/[\\/]/).pop() || 'comprovante-de-protocolo.pdf';
  const filename = providedName.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120).replace(/\.+$/, '') || 'comprovante-de-protocolo.pdf';
  const safeFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  return { filename: safeFilename, size: content.length, content };
}

export async function getTechnicalProjectProtocolReceiptInfo(userId: string, projectId: string): Promise<TechnicalCertificateInfo | null> {
  const cacheKey = `${userId}:${projectId}`;
  const cached = protocolInfoCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.info;
  try {
    const { filename, size } = await getTechnicalProjectProtocolReceipt(userId, projectId);
    const info = { filename, size };
    protocolInfoCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60_000, info });
    return info;
  } catch (error) {
    if (error instanceof FenixError && error.status === 404) protocolInfoCache.set(cacheKey, { expiresAt: Date.now() + 2 * 60_000, info: null });
    throw error;
  }
}

export async function getFenixRequestNotification(userId: string, requestId: string) {
  if (!/^\d+$/.test(requestId)) throw new FenixError('Identificador de solicitação inválido.', 404);
  const response = await (await fenixClientForUser(userId)).post('/api/v1/request/download', {
    solicitacao_id: Number(requestId), tipo_documento: null
  }) as any;
  const payload = response?.data ?? response;
  const encoded = String(payload?.arquivo ?? '');
  if (!encoded || encoded.length > 950_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new FenixError('O Fênix não retornou uma notificação disponível para esta solicitação.', 404);
  }
  const content = Buffer.from(encoded, 'base64');
  if (!content.length || content.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new FenixError('O arquivo de notificação retornado pelo Fênix não é um PDF válido.', 502);
  }
  const providedName = String(payload?.nome_arquivo || `notificacao-${requestId}.pdf`).split(/[\\/]/).pop() || `notificacao-${requestId}.pdf`;
  const filename = providedName.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(0, 120).replace(/\.+$/, '') || `notificacao-${requestId}.pdf`;
  const safeFilename = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  return { filename: safeFilename, size: content.length, content };
}

export async function getTechnicalProjectNotification(userId: string, projectId: string) {
  const detail = await technicalProjectDetails(userId, projectId);
  if (!detail.requestId) throw new FenixError('O projeto não possui uma solicitação atual para consultar a notificação.', 404);
  return getFenixRequestNotification(userId, detail.requestId);
}

type TechnicalProjectDae = { id: string; type: string; status: string; dueDate?: string; paymentDate?: string; available: boolean };
const daeDeliveryCache = new Map<string, { expiresAt: number; mode: 'manual' | 'direct' }>();

async function technicalProjectDaes(userId: string, projectId: string) {
  const detail = await technicalProjectDetails(userId, projectId);
  if (!detail.requestId) return [];
  const client = await fenixClientForUser(userId);
  const response = await client.get(`/api/v1/solicitacoes/${encodeURIComponent(detail.requestId)}/daes`) as any;
  const root = response?.data ?? response;
  const rows = Array.isArray(root) ? root : Array.isArray(root?.data) ? root.data : Array.isArray(root?.rows) ? root.rows : Array.isArray(root?.daes) ? root.daes : [];
  return rows.map((row: any) => {
    const id = String(row.id ?? '');
    const deliveryKey = `${userId}:${projectId}:${id}`;
    let delivery = daeDeliveryCache.get(deliveryKey);
    if (delivery && delivery.expiresAt <= Date.now()) { daeDeliveryCache.delete(deliveryKey); delivery = undefined; }
    return {
      id,
      type: cleanLabel(String(row.tipo_taxa || 'Documento de arrecadação estadual')),
      status: cleanLabel(String(row.status?.nome || row.status?.status || row.status || 'Situação não informada')),
      dueDate: String(row.data_vencimento || row.data_max_pagamento || ''),
      paymentDate: String(row.data_pagamento || ''),
      available: typeof row.url_dae === 'string' && Boolean(row.url_dae)
    };
  }).filter((item: TechnicalProjectDae) => item.id);
}

export async function getTechnicalProjectDaes(userId: string, projectId: string): Promise<TechnicalProjectDae[]> {
  return technicalProjectDaes(userId, projectId);
}

export async function getTechnicalProjectDaeUrl(userId: string, projectId: string, daeId: string) {
  const detail = await technicalProjectDetails(userId, projectId);
  if (!detail.requestId) throw new FenixError('O projeto não possui solicitação atual.', 404);
  const response = await (await fenixClientForUser(userId)).get(`/api/v1/solicitacoes/${encodeURIComponent(detail.requestId)}/daes`) as any;
  const root = response?.data ?? response;
  const rows = Array.isArray(root) ? root : Array.isArray(root?.data) ? root.data : Array.isArray(root?.rows) ? root.rows : Array.isArray(root?.daes) ? root.daes : [];
  const dae = rows.find((row: any) => String(row.id ?? '') === daeId);
  if (!dae || typeof dae.url_dae !== 'string') throw new FenixError('O Fênix não retornou o endereço deste DAE.', 404);
  let url: URL;
  try { url = new URL(dae.url_dae); } catch { throw new FenixError('O endereço do DAE retornado pelo Fênix é inválido.', 502); }
  if (url.protocol !== 'https:' || url.hostname !== 'servicos.sefaz.ba.gov.br' || url.username || url.password) throw new FenixError('O endereço do DAE não pertence ao portal oficial esperado.', 502);
  return url.toString();
}

/** Resolves a DAE directly from a verified requester solicitation, without requiring a linked local project. */
export async function getFenixRequestDaeUrl(userId: string, requestId: string, daeId: string) {
  if (!/^\d+$/.test(requestId) || !/^\d+$/.test(daeId)) throw new FenixError('Identificador de DAE inválido.', 404);
  const response = await (await fenixClientForUser(userId)).get(`/api/v1/solicitacoes/${encodeURIComponent(requestId)}/daes`) as any;
  const root = response?.data ?? response;
  const rows = Array.isArray(root?.daes) ? root.daes : Array.isArray(root) ? root : Array.isArray(root?.data) ? root.data : Array.isArray(root?.rows) ? root.rows : [];
  const matches = rows.filter((row: any) => String(row?.id ?? '') === daeId
    && String(row?.solicitacao_id ?? '') === requestId);
  if (matches.length !== 1 || typeof matches[0]?.url_dae !== 'string' || !matches[0].url_dae.trim()) {
    throw new FenixError('O Fênix não disponibilizou um DAE único para esta solicitação.', matches.length > 1 ? 409 : 404);
  }
  let url: URL;
  try { url = new URL(matches[0].url_dae); } catch { throw new FenixError('O endereço do DAE retornado pelo Fênix é inválido.', 502); }
  if (url.protocol !== 'https:' || url.hostname !== 'servicos.sefaz.ba.gov.br' || url.username || url.password) {
    throw new FenixError('O endereço do DAE não pertence ao portal oficial esperado.', 502);
  }
  return url.toString();
}

export async function getTechnicalProjectDaePdf(userId: string, projectId: string, daeId: string) {
  const detail = await technicalProjectDetails(userId, projectId);
  if (!detail.requestId) throw new FenixError('O projeto não possui solicitação atual.', 404);
  const client = await fenixClientForUser(userId);
  const response = await client.get(`/api/v1/solicitacoes/${encodeURIComponent(detail.requestId)}/daes`) as any;
  const root = response?.data ?? response;
  const rows = Array.isArray(root) ? root : Array.isArray(root?.data) ? root.data : Array.isArray(root?.rows) ? root.rows : Array.isArray(root?.daes) ? root.daes : [];
  const dae = rows.find((row: any) => String(row.id ?? '') === daeId);
  if (!dae || typeof dae.url_dae !== 'string') throw new FenixError('Documento DAE não encontrado no Fênix.', 404);
  let url: URL;
  try { url = new URL(dae.url_dae); } catch { throw new FenixError('O endereço do DAE retornado pelo Fênix é inválido.', 502); }
  const allowedHost = 'servicos.sefaz.ba.gov.br';
  if (url.protocol !== 'https:' || url.hostname !== allowedHost || url.username || url.password) throw new FenixError('O endereço do DAE não pertence ao portal oficial esperado.', 502);
  let fileResponse: Response | undefined;
  for (let redirect = 0; redirect <= 2; redirect++) {
    fileResponse = await fetch(url, { method: 'GET', headers: {
      Accept: 'application/pdf, application/octet-stream, text/html;q=0.9, */*;q=0.8',
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Referer: 'https://servicos.sefaz.ba.gov.br/'
    }, signal: AbortSignal.timeout(25_000), redirect: 'manual' });
    const location = fileResponse.headers.get('location');
    if (fileResponse.status < 300 || fileResponse.status >= 400 || !location) break;
    if (redirect === 2) throw new FenixError('O portal SEFAZ-BA redirecionou o DAE muitas vezes.', 502);
    const next = new URL(location, url);
    if (next.protocol !== 'https:' || next.hostname !== allowedHost || next.username || next.password) throw new FenixError('O portal SEFAZ-BA redirecionou para um endereço não autorizado.', 502);
    url = next;
  }
  if (!fileResponse?.ok || !fileResponse.body) throw new FenixError('O portal SEFAZ-BA não disponibilizou o arquivo DAE.', fileResponse?.status || 502);
  const reader = fileResponse.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > 12_000_000) { await reader.cancel(); throw new FenixError('O arquivo DAE excede o limite aceito.', 413); }
    chunks.push(value);
  }
  const content = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  if (content.subarray(0, 5).toString('ascii') !== '%PDF-') {
    const html = content.toString('utf8');
    const contentType = fileResponse.headers.get('content-type') || '';
    const hasPostForm = /<form\b[^>]*\bmethod\s*=\s*["']?post\b/i.test(html);
    if (contentType.toLowerCase().includes('text/html') && hasPostForm) {
      daeDeliveryCache.set(`${userId}:${projectId}:${daeId}`, { expiresAt: Date.now() + 30 * 60_000, mode: 'manual' });
      throw new FenixError('A SEFAZ exige uma etapa de formulário para abrir este DAE; o painel não enviou o formulário.', 409);
    }
    throw new FenixError('O portal SEFAZ-BA não retornou um PDF DAE válido.', 502);
  }
  daeDeliveryCache.set(`${userId}:${projectId}:${daeId}`, { expiresAt: Date.now() + 30 * 60_000, mode: 'direct' });
  return { filename: `DAE-${daeId.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf`, content, size: content.length };
}

const WEBHOOK_DOCUMENT_LIMIT_BYTES = 1_500_000;
const WEBHOOK_DOCUMENT_TOTAL_LIMIT_BYTES = 5_000_000;

/** Adds only files returned by the Fênix/SEFAZ read routes already used by the panel. */
export async function addProcessDocumentsToWebhook(userId: string, event: ProcessWebhookPayload): Promise<ProcessWebhookPayload> {
  const process = event.after.process;
  const processId = String(process.id || '');
  const storedRemoteId = db.prepare('SELECT remote_id FROM processes WHERE user_id=? AND id=?').get(userId, processId) as { remote_id: string | null } | undefined;
  const remoteProcessId = storedRemoteId?.remote_id || processId.replace(/^[^:]+:/, '');
  const building = event.after.building;
  const association = {
    buildingId: String(building.id || ''),
    buildingName: String(building.reference || ''),
    processId,
    protocol: String(process.protocol || ''),
    processType: String(process.type || '')
  };
  const payload = process.payload && typeof process.payload === 'object' && !Array.isArray(process.payload)
    ? process.payload as Record<string, unknown> : {};
  const sourceDocuments = Array.isArray(payload.documents) ? payload.documents : [];
  const documents: ProcessWebhookDocument[] = sourceDocuments.map((item: any, index) => {
    const name = typeof item === 'string' ? item : String(item?.name || item?.nome || item?.filename || 'Documento');
    const contentBase64 = typeof item?.contentBase64 === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(item.contentBase64)
      ? item.contentBase64 : undefined;
    const source = item?.source === 'test' ? 'test' : 'fenix';
    return {
      id: String(item?.id || `${processId}:metadata:${index}`), name,
      type: typeof item === 'string' ? 'Documento do processo' : String(item?.type || item?.tipo || 'Anexo'),
      ...(item?.date || item?.createdAt ? { date: String(item.date || item.createdAt) } : {}),
      ...(item?.uploadedBy ? { uploadedBy: String(item.uploadedBy) } : {}),
      ...(item?.uploadedAt ? { uploadedAt: String(item.uploadedAt) } : {}),
      mimeType: String(item?.mimeType || item?.mime_type || 'application/octet-stream'), size: Number(item?.size) || 0,
      source, associatedWith: association, availability: contentBase64 ? 'included' : 'metadata_only',
      ...(contentBase64 ? { contentBase64 } : { note: 'O Fênix informou o documento, mas não disponibilizou o conteúdo binário nesta consulta.' })
    };
  });
  const files: Array<{ id: string; name: string; type: string; source: 'fenix' | 'sefaz-ba'; content: Buffer }> = [];
  const addFile = (id: string, name: string, type: string, source: 'fenix' | 'sefaz-ba', content: Buffer) => {
    if (content.subarray(0, 5).toString('ascii') === '%PDF-') files.push({ id, name, type, source, content });
  };
  const tryRead = async (id: string, type: string, source: 'fenix' | 'sefaz-ba', read: () => Promise<{ filename: string; content: Buffer }>) => {
    try { const file = await read(); addFile(id, file.filename, type, source, file.content); }
    catch { /* Missing or unauthorized files remain absent; sync and webhook still proceed. */ }
  };

  if (processId.startsWith('technicalproject:')) {
    const projectId = remoteProcessId;
    try {
      const daes = await getTechnicalProjectDaes(userId, projectId);
      const reads: Array<Promise<void>> = [
        tryRead(`${processId}:protocol-receipt`, 'Comprovante de protocolo', 'fenix', () => getTechnicalProjectProtocolReceipt(userId, projectId)),
        tryRead(`${processId}:certificate`, 'Certificado de aprovação', 'fenix', () => getTechnicalProjectCertificate(userId, projectId)),
        tryRead(`${processId}:notification`, 'Notificação oficial', 'fenix', () => getTechnicalProjectNotification(userId, projectId))
      ];
      for (const dae of daes.slice(0, 4)) {
        const metadata: ProcessWebhookDocument = {
          id: `${processId}:dae:${dae.id}`, name: dae.type, type: 'Documento de arrecadação (DAE)',
          ...(dae.dueDate ? { date: dae.dueDate } : {}), mimeType: 'application/pdf', size: 0,
          source: 'fenix', associatedWith: association, availability: 'metadata_only',
          note: 'O link do DAE é disponibilizado pela SEFAZ; o PDF pode exigir uma etapa manual.'
        };
        documents.push(metadata);
        if (dae.available) reads.push(tryRead(metadata.id, metadata.type, 'sefaz-ba', () => getTechnicalProjectDaePdf(userId, projectId, dae.id)));
      }
      await Promise.all(reads);
    } catch { /* Preserve metadata and deliver the process event even if Fênix document lookup fails. */ }
  } else if (processId.startsWith('request:')) {
    const requestId = remoteProcessId;
    await tryRead(`${processId}:notification`, 'Notificação oficial', 'fenix', () => getFenixRequestNotification(userId, requestId));
  }

  let totalBytes = 0;
  for (const file of files.slice(0, 8)) {
    const existingIndex = documents.findIndex((doc) => doc.id === file.id || (doc.name === file.name && doc.availability === 'included'));
    if (existingIndex >= 0 && documents[existingIndex]?.availability === 'included') continue;
    const fits = file.content.length <= WEBHOOK_DOCUMENT_LIMIT_BYTES && totalBytes + file.content.length <= WEBHOOK_DOCUMENT_TOTAL_LIMIT_BYTES;
    const enrichedDocument: ProcessWebhookDocument = {
      id: file.id, name: file.name, type: file.type, mimeType: 'application/pdf', size: file.content.length,
      source: file.source, associatedWith: association,
      availability: fits ? 'included' : 'metadata_only',
      ...(fits ? { contentBase64: file.content.toString('base64') } : { note: 'Arquivo omitido do payload por exceder o limite de tamanho do webhook.' })
    };
    if (existingIndex >= 0) documents[existingIndex] = { ...documents[existingIndex]!, ...enrichedDocument };
    else documents.push(enrichedDocument);
    if (fits) totalBytes += file.content.length;
  }

  if (event.changes.event === 'webhook.test' && !documents.some((doc) => doc.availability === 'included' && doc.contentBase64)) {
    const example = Buffer.from('Documento sintético para validar o envio Base64 do webhook.');
    documents.push({
      id: 'webhook-test-document', name: 'anexo-exemplo.txt', type: 'Arquivo sintético de teste',
      mimeType: 'text/plain', size: example.length, source: 'test', associatedWith: association,
      availability: 'included', contentBase64: example.toString('base64'),
      note: 'Arquivo sintético; não contém dados de processo.'
    });
  }

  return {
    ...event,
    after: { ...event.after, process: { ...process, payload: { ...payload, documents } } }
  };
}

function records(value: any): any[] {
  if (Array.isArray(value)) return value;
  for (const candidate of [value?.data, value?.rows, value?.items, value?.results, value?.edifications, value?.requests, value?.technicalprojects, value?.surveys, value?.survey]) {
    if (Array.isArray(candidate)) return candidate;
    if (candidate && typeof candidate === 'object') {
      for (const nested of [candidate.data, candidate.rows, candidate.items, candidate.results, candidate.surveys, candidate.survey]) if (Array.isArray(nested)) return nested;
    }
  }
  return [];
}

async function allRecords(client: FenixClient, path: string, query: Record<string, string | number>) {
  const pageSize = 100;
  const firstPage = await client.get(path, { ...query, page: 1, perPage: pageSize }) as any;
  const firstRows = records(firstPage);
  const total = Number(firstPage?.total ?? firstPage?.data?.total ?? firstRows.length);
  if (!Number.isFinite(total) || total <= firstRows.length) return firstRows;
  const pageCount = Math.ceil(total / pageSize);
  if (pageCount > 100) throw new FenixError(`A consulta ${path} excede o limite de páginas; os dados anteriores foram preservados.`);
  const rows = [...firstRows];
  for (let page = 2; page <= pageCount; page++) {
    const result = await client.get(path, { ...query, page, perPage: pageSize });
    const batch = records(result);
    if (!batch.length) break;
    rows.push(...batch);
  }
  if (rows.length < total) throw new FenixError(`A consulta ${path} retornou ${rows.length} de ${total} registros; os dados anteriores foram preservados.`);
  return rows.slice(0, total);
}

export async function listFenixRequesterRequests(userId: string, clientOverride?: FenixClient): Promise<any[]> {
  const client = clientOverride || await fenixClientForUser(userId);
  return allRecords(client, '/api/v1/request', { tipo_lista: 'minhas_solicitacoes' });
}

export async function listFenixSurveys(userId: string, clientOverride?: FenixClient): Promise<any[]> {
  const client = clientOverride || await fenixClientForUser(userId);
  return allRecords(client, '/api/v1/survey', {});
}

export async function verifyFenixRequesterIdentity(userId: string, clientOverride?: FenixClient): Promise<string> {
  const user = db.prepare('SELECT fenix_user_id FROM users WHERE id=? AND demo=0').get(userId) as { fenix_user_id: string | null } | undefined;
  const expectedId = String(user?.fenix_user_id || '').trim();
  if (!expectedId) throw new FenixError('Identidade Fênix da conta não encontrada.', 401);
  const client = clientOverride || await fenixClientForUser(userId);
  const details = await client.get('/api/v1/detailsRequester') as any;
  const actualId = String(first(details, ['user.id', 'data.user.id', 'id'], '')).trim();
  if (!actualId || actualId !== expectedId) {
    throw new FenixError('A sessão Fênix não corresponde à conta vinculada.', 401);
  }
  return actualId;
}

export async function listFenixSapMigrations(userId: string, clientOverride?: FenixClient): Promise<any[]> {
  const client = clientOverride || await fenixClientForUser(userId);
  return allRecords(client, '/api/v1/migracoes-sap', {});
}

export async function getFenixSapMigrationDetail(userId: string, migrationId: string, clientOverride?: FenixClient): Promise<any | null> {
  const client = clientOverride || await fenixClientForUser(userId);
  const response = await client.get(`/api/v1/migracoes-sap/${encodeURIComponent(migrationId)}`) as any;
  const migration = response?.data?.migracao;
  return migration && typeof migration === 'object' && !Array.isArray(migration) ? migration : null;
}

export async function listFenixRemanejamentos(userId: string, clientOverride?: FenixClient): Promise<any[]> {
  const client = clientOverride || await fenixClientForUser(userId);
  return allRecords(client, '/api/v1/remanejamentos', {});
}

export async function getFenixRemanejamentoDetail(userId: string, remanejamentoId: string, clientOverride?: FenixClient): Promise<any | null> {
  const client = clientOverride || await fenixClientForUser(userId);
  const response = await client.get(`/api/v1/remanejamentos/${encodeURIComponent(remanejamentoId)}`) as any;
  const remanejamento = response?.data?.remanejamento;
  return remanejamento && typeof remanejamento === 'object' && !Array.isArray(remanejamento) ? remanejamento : null;
}

const first = (object: any, keys: string[], fallback: any = ''): any => {
  for (const key of keys) {
    const value = key.split('.').reduce((current, part) => current?.[part], object);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return fallback;
};

export type FenixBuildingOption = { id: string; reference: string; municipality: string };

function mapFenixBuildingOptions(rows: any[]): FenixBuildingOption[] {
  const seen = new Set<string>();
  return rows.flatMap((building) => {
    const id = String(first(building, ['id', 'edificacao_id'], ''));
    if (!id || seen.has(id)) return [];
    seen.add(id);
    return [{
      id,
      reference: cleanLabel(first(building, ['reference_name', 'nome', 'name', 'razao_social', 'nome_fantasia'], `Edificação ${id}`)).slice(0, 180),
      municipality: cleanLabel(first(building, ['address.county', 'county', 'municipio.nome', 'municipality', 'cidade'], '')).slice(0, 120)
    }];
  });
}

export async function listFenixEdificationsForJar(jar: CookieJar, fenixUserId: string): Promise<FenixBuildingOption[]> {
  const client = new FenixClient(jar);
  const requester = await client.get('/api/v1/detailsRequester') as any;
  const actualUserId = String(first(requester, ['user.id', 'data.user.id', 'id'], fenixUserId));
  if (!actualUserId || actualUserId !== fenixUserId) throw new FenixError('A sessão retornou uma identidade Fênix diferente. Entre novamente.');
  const rows = await allRecords(client, `/api/v1/usuarios/${encodeURIComponent(actualUserId)}/edifications`, {});
  return mapFenixBuildingOptions(rows);
}

export async function listFenixEdificationsForUser(userId: string): Promise<FenixBuildingOption[]> {
  const user = db.prepare('SELECT fenix_user_id, session_ciphertext FROM users WHERE id=? AND demo=0').get(userId) as { fenix_user_id: string | null; session_ciphertext: string | null } | undefined;
  if (!user?.fenix_user_id || !user.session_ciphertext) throw new FenixError('Sessão Fênix não encontrada. Reconecte a conta.');
  const jar = CookieJar.deserializeSync(JSON.parse(unseal(user.session_ciphertext)));
  const rows = await listFenixEdificationsForJar(jar, user.fenix_user_id);
  db.prepare('UPDATE users SET session_ciphertext=? WHERE id=?').run(seal(JSON.stringify(jar.serializeSync())), userId);
  return rows;
}

function cleanLabel(value: unknown) {
  return String(value || '')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[e-mail removido]')
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF removido]')
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, '[CNPJ removido]')
    .replace(/\b\(?\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, '[telefone removido]');
}

export interface FenixProcessMeta {
  solicitacaoId?: number | null;
  projetoTecnicoId?: number | null;
  sptId?: number | null;
  edificacaoId?: number | null;
  statusSlug?: string | null;
  tipoSolicitacaoId?: number | null;
  tipoSolicitacaoSlug?: string | null;
  tipoProjetoId?: number | null;
  renovacao?: boolean;
  responsavelId?: number | null;
  numProjeto?: string | null;
  ativo?: string | null;
  evento?: string | null;
  sptDataFinal?: string | null;
  dataValidade?: string | null;
  hasCertificadoExterno?: boolean;
}

export interface FenixProcessAction {
  key:
    | 'solicitar_vistoria'
    | 'solicitar_revistoria'
    | 'solicitar_reanalise'
    | 'reavaliacao_renovacao'
    | 'solicitar_renovacao'
    | 'editar_projeto'
    | 'cancelar_solicitacao'
    | 'cancelar_processo'
    | 'baixar_notificacao'
    | 'baixar_certificado'
    | 'baixar_protocolo';
  label: string;
  shortLabel: string;
  icon: 'walk_transfer' | 'autorenew' | 'edit' | 'cloud_wine' | 'cloud_green' | 'cancel';
  tone: 'wine' | 'green' | 'danger';
  kind: 'download' | 'mutation' | 'edit_draft';
  downloadUrl?: string;
  confirmTitle?: string;
  confirmMessage?: string;
  eligibility?: 'oficial-permitida' | 'oficial-bloqueada' | 'heuristica-nao-confirmada' | 'heuristica-bloqueada';
}

export function extractFenixMeta(process: any): FenixProcessMeta {
  if (!process || typeof process !== 'object') return {};
  const numOrNull = (v: unknown): number | null => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const strOrNull = (v: unknown): string | null => {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    return s.length > 0 ? s : null;
  };
  const boolOrFalse = (v: unknown): boolean => {
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v === 1;
    if (typeof v === 'string') return v === 'true' || v === '1' || v === 'S' || v.toLowerCase() === 'sim';
    return false;
  };

  const rawMeta = process.fenixMeta && typeof process.fenixMeta === 'object' ? process.fenixMeta : {};

  const solicitacaoId = rawMeta.solicitacaoId !== undefined ? rawMeta.solicitacaoId : numOrNull(first(process, ['solicitacao_id', 'solicitacao.id', 'id_solicitacao', process.__source === 'request' ? 'id' : 'solicitacao_id'], null));
  const projetoTecnicoId = rawMeta.projetoTecnicoId !== undefined ? rawMeta.projetoTecnicoId : numOrNull(first(process, ['projeto_tecnico_id', 'projeto_tecnico.id', 'id_projeto_tecnico', process.__source === 'technicalproject' ? 'id' : 'projeto_tecnico_id'], null));
  const sptId = rawMeta.sptId !== undefined ? rawMeta.sptId : numOrNull(first(process, ['spt_id', 'spt.id', 'solicitacao_projeto_tecnico_id', 'spt.spt_id'], null));
  const edificacaoId = rawMeta.edificacaoId !== undefined ? rawMeta.edificacaoId : numOrNull(first(process, ['edificacao_id', 'edificacao.id', 'edification_id', 'edification.id', 'imovel.id'], null));
  const statusSlug = rawMeta.statusSlug !== undefined ? rawMeta.statusSlug : strOrNull(first(process, ['status_slug', 'status.slug', 'status.status_slug', 'slug_status'], null));
  const tipoSolicitacaoId = rawMeta.tipoSolicitacaoId !== undefined ? rawMeta.tipoSolicitacaoId : numOrNull(first(process, ['tipo_solicitacao_id', 'tipo_solicitacao.id'], null));
  const tipoSolicitacaoSlug = rawMeta.tipoSolicitacaoSlug !== undefined ? rawMeta.tipoSolicitacaoSlug : strOrNull(first(process, ['tipo_solicitacao_slug', 'tipo_solicitacao.slug', 'sigla'], null));
  const tipoProjetoId = rawMeta.tipoProjetoId !== undefined ? rawMeta.tipoProjetoId : numOrNull(first(process, ['tipo_projeto_id', 'tipo_projeto.id', 'tipo_id', 'projeto_tecnico.tipo_projeto_id'], null));
  const renovacao = rawMeta.renovacao !== undefined ? rawMeta.renovacao : boolOrFalse(first(process, ['renovacao', 'is_renovacao', 'fl_renovacao'], false));
  const responsavelId = rawMeta.responsavelId !== undefined ? rawMeta.responsavelId : numOrNull(first(process, ['responsavel_id', 'responsavel.id', 'user_id', 'usuario_id'], null));
  const numProjeto = rawMeta.numProjeto !== undefined ? rawMeta.numProjeto : strOrNull(first(process, ['num_projeto', 'n_projeto', 'numero_projeto', 'num_processo', 'projeto_tecnico.num_projeto'], null));
  const ativo = rawMeta.ativo !== undefined ? rawMeta.ativo : strOrNull(first(process, ['ativo', 'fl_ativo'], null));
  const evento = rawMeta.evento !== undefined ? rawMeta.evento : strOrNull(first(process, ['evento', 'fl_evento'], null));
  const sptDataFinal = rawMeta.sptDataFinal !== undefined ? rawMeta.sptDataFinal : strOrNull(first(process, ['spt_data_final', 'spt.data_final', 'data_final'], null));
  const dataValidade = rawMeta.dataValidade !== undefined ? rawMeta.dataValidade : strOrNull(first(process, ['data_validade', 'dt_validade', 'validade', 'validUntil'], null));
  const hasCertificadoExterno = rawMeta.hasCertificadoExterno !== undefined ? rawMeta.hasCertificadoExterno : boolOrFalse(first(process, ['has_certificado_externo', 'tem_certificado_externo', 'certificado_externo'], false));

  return {
    solicitacaoId,
    projetoTecnicoId,
    sptId,
    edificacaoId,
    statusSlug,
    tipoSolicitacaoId,
    tipoSolicitacaoSlug,
    tipoProjetoId,
    renovacao,
    responsavelId,
    numProjeto,
    ativo,
    evento,
    sptDataFinal,
    dataValidade,
    hasCertificadoExterno
  };
}

export function safeProcessPayload(process: any) {
  const rawDocuments = first(process, ['documents', 'documentos', 'files', 'anexos'], []);
  const documents = (Array.isArray(rawDocuments) ? rawDocuments : []).map((doc: any) => typeof doc === 'string'
    ? cleanLabel(doc)
    : {
      name: cleanLabel(first(doc, ['name', 'nome', 'filename', 'arquivo'], 'Documento')),
      type: cleanLabel(first(doc, ['tipo_documento.nome', 'tipo', 'type'], 'Anexo')),
      date: String(first(doc, ['created_at', 'data', 'data_envio'], '')),
      uploadedBy: cleanLabel(first(doc, ['uploaded_by.name', 'usuario.nome', 'user.name', 'created_by.name', 'responsavel.nome', 'enviado_por.name'], ''))
    });
  const rawTimeline = first(process, ['timeline', 'historico', 'movimentacoes', 'history'], []);
  const timeline = (Array.isArray(rawTimeline) ? rawTimeline : []).map((step: any) => ({
    label: cleanLabel(first(step, ['label', 'etapa', 'descricao', 'status'], 'Movimentação')),
    date: String(first(step, ['date', 'data', 'created_at'], '')),
    done: Boolean(first(step, ['done', 'concluido'], false)),
    current: Boolean(first(step, ['current', 'atual'], false))
  }));
  const fenixMeta = extractFenixMeta(process);
  return { documents, timeline, fenixMeta };
}

export type FenixActionEligibilityInput = Record<string, { allowed: boolean | null; source: 'oficial' | 'heuristica' } | null | undefined> | null | undefined;

/**
 * Regra de negócio devolvida pelo Fênix em falha de escrita (ex.:
 * `data.regra = "prazoVencido" | "prazoExpirado"` em `gerarNumeroSolicitacao`).
 * Evidência: bundle ao vivo `app.05d2a1c1.js` (`gerarSolicitacao` trata
 * `a.data.regra` com diálogo próprio, sem repetir o POST). Regra terminal:
 * o painel não repete o envio, só relê/consulta.
 */
export function fenixWriteRegraOf(error: unknown): string | null {
  const data = (error as { data?: unknown } | null | undefined)?.data;
  const nested = data && typeof data === 'object' ? (data as Record<string, unknown>).data : null;
  const regra = data && typeof data === 'object'
    ? (data as Record<string, unknown>).regra ?? (nested && typeof nested === 'object' ? (nested as Record<string, unknown>).regra : null)
    : null;
  return typeof regra === 'string' && regra.trim() ? regra.trim() : null;
}

/**
 * Tipo enviado em `POST gerarNumeroSolicitacao`.
 * Evidência: todos os call sites ao vivo (`gerarSolicitacao` na lista request,
 * no detalhe e na survey) reenviam `tipo_solicitacao_id` da linha oficial,
 * nunca um mapa fixo por botão. O fallback preserva o comportamento anterior
 * quando a linha oficial não traz tipo.
 */
export function resolveGerarSolicitacaoTipoId(rowTipoId: number, action: string): number {
  if (Number.isSafeInteger(rowTipoId) && rowTipoId > 0) return rowTipoId;
  return action === 'solicitar_vistoria' ? 3 : action === 'solicitar_revistoria' ? 4 : 2;
}

export function computeFenixProcessActions(
  paramsOrProcess: any,
  maybeBuildingId?: string,
  eligibility?: FenixActionEligibilityInput
): FenixProcessAction[] {
  const process = paramsOrProcess && paramsOrProcess.process ? paramsOrProcess.process : paramsOrProcess;
  const buildingId = String(
    (paramsOrProcess && paramsOrProcess.buildingId) || maybeBuildingId || process?.buildingId || process?.building_id || ''
  );
  if (!process || typeof process !== 'object') return [];
  const explicitEligibility: Record<string, { allowed: boolean | null; source: 'oficial' | 'heuristica' }> =
    (paramsOrProcess && typeof paramsOrProcess.eligibility === 'object' && paramsOrProcess.eligibility) || eligibility || {};

  let payloadObj: any = {};
  if (typeof process.payload === 'string') {
    try { payloadObj = JSON.parse(process.payload); } catch {}
  } else if (process.payload && typeof process.payload === 'object') {
    payloadObj = process.payload;
  } else if (process.raw && typeof process.raw === 'object') {
    payloadObj = process.raw;
  }

  const fenixMeta: FenixProcessMeta = {
    ...extractFenixMeta(process),
    ...(payloadObj.fenixMeta || {}),
    ...(process.fenixMeta || {})
  };

  const slugify = (text: string): string =>
    String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

  const rawStatus = String(process.status || '');
  const rawStage = String(process.stage || '');
  let statusSlug = fenixMeta.statusSlug ? slugify(fenixMeta.statusSlug) : slugify(rawStatus);

  if (!statusSlug || statusSlug === 'em-acompanhamento') {
    if (/notificad.*vistoria/i.test(`${rawStatus} ${rawStage}`)) statusSlug = 'notificado-vistoria';
    else if (/notificad/i.test(`${rawStatus} ${rawStage}`)) statusSlug = 'notificado';
    else if (/homologad/i.test(`${rawStatus} ${rawStage}`)) statusSlug = 'homologado';
    else if (/pendente.*doc/i.test(`${rawStatus} ${rawStage}`)) statusSlug = 'pendente-de-documentacao';
    else if (/pendente.*pag/i.test(`${rawStatus} ${rawStage}`)) statusSlug = 'pendente-de-pagamento';
    else if (/cadastrad/i.test(`${rawStatus} ${rawStage}`)) statusSlug = 'cadastrado';
    else if (/cancelad/i.test(`${rawStatus} ${rawStage}`)) statusSlug = 'cancelado';
  }

  const tipoSolicitacaoId = fenixMeta.tipoSolicitacaoId ?? null;
  const tipoSolicitacaoSlug = (fenixMeta.tipoSolicitacaoSlug || '').toLowerCase();
  const processType = String(process.type || '');
  const typeAndStage = `${processType} ${rawStage}`.toLowerCase();

  const isVistoria =
    (tipoSolicitacaoId !== null && [3, 4].includes(tipoSolicitacaoId)) ||
    ['vistoria', 'revistoria'].includes(tipoSolicitacaoSlug) ||
    (/\b(re)?vistoria\b/i.test(processType) && !/pts/i.test(processType));

  const isPtsAvcb =
    (tipoSolicitacaoId !== null && [6, 8].includes(tipoSolicitacaoId)) ||
    /ptsavcb/i.test(processType) ||
    (/pts/i.test(processType) && /avcb/i.test(processType));

  const isAnalisePt =
    (tipoSolicitacaoId !== null && [1, 2].includes(tipoSolicitacaoId)) ||
    (/\ban[aá]lise\b/i.test(processType) && !/pts/i.test(processType)) ||
    (!isVistoria && !isPtsAvcb && !/pts/i.test(processType) && (/^pt\b/i.test(processType) || /projeto t[eé]cnico/i.test(processType)));

  const renovacao =
    Boolean(fenixMeta.renovacao) ||
    /renova[cç][aã]o/i.test(typeAndStage);

  // Gates alinhados ao bundle ao vivo app.05d2a1c1.js (lista request + survey).
  // O papel (solicitante/protocolista) e o dono (protocolista_id/usuario_id)
  // só existem na sessão oficial: sem o POST de permissão, a oferta segue
  // marcada como heurística não confirmada (rede de segurança no fim da função).
  // `ativo` é tolerante: só nega quando o valor oficial conhecido nega
  // (ao vivo: showSolicitarRenovacao/Reavaliacao exigem ativo S; showSolicitarReanalise nega ativo N).
  const ativoOk = !fenixMeta.ativo || fenixMeta.ativo === 'S';
  const isPtsAnaliseSlug = ['ptsclcb-analise', 'ptsavcb-analise'].includes(tipoSolicitacaoSlug);

  const protocol = String(process.protocol || '').trim();
  const processId = String(process.id || '');

  const actions: FenixProcessAction[] = [];

  // 3. Ação Dinâmica Principal (1º botão à esquerda)
  // Ao vivo: showSolicitarReavaliacaoRenovacao = status em
  // [notificado, notificado-vistoria, edit-reavaliacao-renovacao] + renovacao + ativo S.
  if (['notificado', 'notificado-vistoria', 'edit-reavaliacao-renovacao'].includes(statusSlug) && renovacao && ativoOk) {
    actions.push({
      key: 'reavaliacao_renovacao',
      label: isVistoria ? 'Solicitar Revistoria da Renovação' : 'Solicitar Reanálise da Renovação',
      shortLabel: isVistoria ? 'Revistoria Renov.' : 'Reanálise Renov.',
      icon: 'autorenew',
      tone: 'wine',
      kind: 'mutation',
      confirmTitle: 'Confirmar Reavaliação da Renovação',
      confirmMessage: `Deseja ${isVistoria ? 'solicitar a revistoria da renovação' : 'solicitar a reanálise da renovação'} da solicitação ${protocol || 'deste processo'} diretamente no Fênix CBMBA?`
    });
  } else if (['notificado', 'notificado-vistoria'].includes(statusSlug) && !renovacao) {
    if (isVistoria) {
      actions.push({
        key: 'solicitar_revistoria',
        label: 'Solicitar Revistoria',
        shortLabel: 'Solicitar Revistoria',
        icon: 'walk_transfer',
        tone: 'wine',
        kind: 'mutation',
        confirmTitle: 'Solicitar Revistoria no Fênix',
        confirmMessage: 'Deseja gerar uma nova solicitação de Revistoria para este processo no Fênix CBMBA?'
      });
    // Ao vivo: showSolicitarReanalise(status, tipoId, ativo, renovacao) exige
    // tipo 6/8 + status notificado-vistoria + ativo !== 'N' + !renovacao
    // (via gerarSolicitacao, mesmo POST das demais).
    } else if (statusSlug === 'notificado-vistoria' && isPtsAvcb && fenixMeta.ativo !== 'N') {
      actions.push({
        key: 'solicitar_reanalise',
        label: 'Solicitar Reanálise',
        shortLabel: 'Solicitar Reanálise',
        icon: 'walk_transfer',
        tone: 'wine',
        kind: 'mutation',
        confirmTitle: 'Solicitar Reanálise no Fênix',
        confirmMessage: 'Deseja gerar uma nova solicitação de Reanálise para este processo no Fênix CBMBA?'
      });
    } else {
      actions.push({
        key: 'editar_projeto',
        label: 'Preparar rascunho local do projeto',
        shortLabel: 'Rascunho local',
        icon: 'edit',
        tone: 'wine',
        kind: 'edit_draft'
      });
    }
  } else if (['cadastrado', 'comunicacao-analista-solicitante', 'em-correcao-protocolo', 'em-retificacao'].includes(statusSlug) && !isVistoria) {
    actions.push({
      key: 'editar_projeto',
      label: 'Preparar rascunho local do projeto',
      shortLabel: 'Rascunho local',
      icon: 'edit',
      tone: 'wine',
      kind: 'edit_draft'
    });
  // Ao vivo: showSolicitarVistoria = !renovacao e [(homologado|homologado-sap +
  // tipo 1/2) ou (notificado + tipo 3/4)]. homologado-sap nunca gera POST: o
  // Fenix abre a solicitação existente (gerarSolicitacao desvia para
  // abrirSolicitacao). Rótulo ao vivo (setNomeBotaoVistoria): homologado(-sap)
  // + tipo 1/2 → 'Solicitar Vistoria', senão 'Solicitar Revistoria'.
  } else if (statusSlug === 'homologado' && !renovacao && isAnalisePt && !fenixMeta.sptDataFinal) {
    actions.push({
      key: 'solicitar_vistoria',
      label: 'Solicitar Vistoria',
      shortLabel: 'Solicitar Vistoria',
      icon: 'walk_transfer',
      tone: 'wine',
      kind: 'mutation',
      confirmTitle: 'Solicitar Vistoria no Fênix',
      confirmMessage: 'O projeto técnico está homologado na análise. Deseja gerar a solicitação de Vistoria no Fênix CBMBA?'
    });
  } else if (statusSlug === 'homologado' && !renovacao && isVistoria && !fenixMeta.sptDataFinal) {
    actions.push({
      key: 'solicitar_revistoria',
      label: 'Solicitar Revistoria',
      shortLabel: 'Solicitar Revistoria',
      icon: 'walk_transfer',
      tone: 'wine',
      kind: 'mutation',
      confirmTitle: 'Solicitar Revistoria no Fênix',
      confirmMessage: 'A vistoria está homologada. Deseja gerar uma nova solicitação de Revistoria para este processo no Fênix CBMBA?'
    });
  // Ao vivo: showSolicitarRenovacao = certificado + papel + status em
  // [homologado, edit-renovacao, edit-reavaliacao-renovacao] + slug fora de
  // [analise, reanalise] + ativo S + evento N + (edit-reavaliacao-renovacao ou
  // hoje > validade − 3 meses, via certificado_aprovacao_externo.data_validade).
  // Sem certificado/ativo no snapshot local, a checagem é tolerante (90 dias
  // como aproximação dos 3 meses, sobre dataValidade/validUntil).
  } else if (['homologado', 'edit-renovacao', 'edit-reavaliacao-renovacao'].includes(statusSlug) && !isAnalisePt && !['analise', 'reanalise'].includes(tipoSolicitacaoSlug) && fenixMeta.evento !== 'S' && ativoOk) {
    const validStr = fenixMeta.dataValidade || process.validUntil || '';
    let shouldShowRenewal = false;
    if (validStr) {
      const validTime = Date.parse(validStr);
      if (Number.isFinite(validTime)) {
        const diffDays = (validTime - Date.now()) / 86_400_000;
        if (diffDays <= 90) shouldShowRenewal = true;
      }
    }
    if (shouldShowRenewal) {
      actions.push({
        key: 'solicitar_renovacao',
        label: 'Solicitar Renovação',
        shortLabel: 'Solicitar Renovação',
        icon: 'autorenew',
        tone: 'wine',
        kind: 'mutation',
        confirmTitle: 'Solicitar Renovação no Fênix',
        confirmMessage: 'Deseja iniciar a solicitação de renovação desta licença no Fênix CBMBA?'
      });
    }
  // Ao vivo: showCancelarSolicitacao(slug, status, renovacao, protocolista_id,
  // usuario_id, autorizo) = (slug 'vistoria' ou (slug pts*-analise + renovacao))
  // + status em [pendente-de-documentacao, pendente-de-pagamento] + regra de dono.
  // showCancelarProcesso(item) = papel solicitante + !renovacao + mesma dupla de
  // status + tipo fora de [3, 4] (+ mesma regra de dono). showCancelarSolicitacaoProtocolada
  // exige chefe-da-secao/coordenador-de-vistoria + vistoria + protocolado: fora do
  // perfil solicitante, não implementada. Sem usuário corrente no painel, a regra
  // de dono fica para o POST de permissão; com slug oficial vale o gate exato,
  // sem slug vale a heurística local (marcada como não confirmada abaixo).
  } else if (['pendente-de-documentacao', 'pendente-de-pagamento'].includes(statusSlug)) {
    let cancelKey: 'cancelar_solicitacao' | 'cancelar_processo' | null = null;
    if (tipoSolicitacaoSlug) {
      if (tipoSolicitacaoSlug === 'vistoria' || (isPtsAnaliseSlug && renovacao)) cancelKey = 'cancelar_solicitacao';
      else if (!renovacao && tipoSolicitacaoSlug !== 'revistoria' && !(tipoSolicitacaoId !== null && [3, 4].includes(tipoSolicitacaoId))) cancelKey = 'cancelar_processo';
    } else if (isVistoria || (renovacao && /pts/i.test(processType))) {
      cancelKey = 'cancelar_solicitacao';
    } else if (!renovacao) {
      cancelKey = 'cancelar_processo';
    }
    if (cancelKey) {
      actions.push({
        key: cancelKey,
        label: cancelKey === 'cancelar_solicitacao' ? 'Cancelar Solicitação' : 'Cancelar Processo',
        shortLabel: 'Cancelar',
        icon: 'cancel',
        tone: 'danger',
        kind: 'mutation',
        confirmTitle: 'Atenção — Cancelamento no Fênix',
        confirmMessage: 'O cancelamento com boleto(s) DAE pago(s) inviabilizará sua utilização em outros processos (exigindo pedido de estorno junto à SEFAZ-BA). Deseja realmente cancelar?'
      });
    }
  }

  // 4. Nuvem Vinho (cloud_wine — #71292a)
  if (['notificado', 'notificado-vistoria'].includes(statusSlug)) {
    actions.push({
      key: 'baixar_notificacao',
      label: 'Baixar Notificação',
      shortLabel: 'Notificação',
      icon: 'cloud_wine',
      tone: 'wine',
      kind: 'download',
      downloadUrl: `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(processId)}/notification`
    });
  } else if (statusSlug === 'homologado') {
    actions.push({
      key: 'baixar_certificado',
      label: 'Baixar Certificado',
      shortLabel: 'Certificado',
      icon: 'cloud_wine',
      tone: 'wine',
      kind: 'download',
      downloadUrl: `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(processId)}/certificate`
    });
  }

  // 5. Nuvem Verde (cloud_green — #4CAF50)
  const excludedProtocolSlugs = [
    'cadastrado',
    'pendente-de-documentacao',
    'pendente-de-pagamento',
    'pagamento-confirmado',
    'homologado-sap',
    'cancelado',
    'pendente-de-documentacao-sap'
  ];
  if (statusSlug && !excludedProtocolSlugs.includes(statusSlug)) {
    actions.push({
      key: 'baixar_protocolo',
      label: 'Baixar Protocolo',
      shortLabel: 'Protocolo',
      icon: 'cloud_green',
      tone: 'green',
      kind: 'download',
      downloadUrl: `/api/buildings/${encodeURIComponent(buildingId)}/processes/${encodeURIComponent(processId)}/protocol`
    });
  }

  // Elegibilidade (escopo 4): a permissão oficial prevalece sobre a heurística.
  // Sem permissão injetada, mutações seguem marcadas como heurística não
  // confirmada; o painel nunca consulta os POSTs de permissão com sessão real.
  return actions.flatMap((action) => {
    if (action.kind !== 'mutation') return [action];
    const decision = explicitEligibility[action.key] ?? null;
    if (decision?.source === 'oficial') {
      if (!decision.allowed) return [];
      return [{ ...action, eligibility: 'oficial-permitida' as const }];
    }
    return [{ ...action, eligibility: 'heuristica-nao-confirmada' as const }];
  });
}

function safeBuildingPayload(building: any): Record<string, unknown> {
  const forbiddenKey = /cookie|authorization|auth|password|senha|token|secret|captcha|session|credential|header/i;
  const sanitize = (value: unknown): unknown => {
    if (typeof value === 'string') return cleanLabel(value);
    if (Array.isArray(value)) return value.map(sanitize);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !forbiddenKey.test(key))
        .map(([key, nested]) => [key, sanitize(nested)]));
    }
    if (typeof value === 'number' || typeof value === 'boolean' || value === null) return value;
    return undefined;
  };
  const result = sanitize(building);
  return result && typeof result === 'object' && !Array.isArray(result) ? result as Record<string, unknown> : {};
}

function processBuildingId(process: any) {
  return String(first(process, ['edificacao_id', 'edification_id', 'edificationId', 'edificacao.id', 'edification.id', 'imovel.id'], ''));
}

function processStatus(process: any) {
  return String(first(process, ['status.descricao', 'status.name', 'status', 'situacao', 'etapa_atual', 'project_status.name', 'project_status'], 'Em acompanhamento'));
}

function processProtocol(process: any) {
  return String(first(process, ['n_protocolo_format', 'n_solicitacao_format', 'num_projeto', 'n_protocolo', 'n_protocolo_sap', 'protocolo', 'protocol', 'numero_processo', 'solicitacao', 'n_projeto'], ''));
}

export async function syncFenixUser(userId: string) {
  const user = db.prepare('SELECT id, fenix_user_id, session_ciphertext, last_sync FROM users WHERE id = ? AND demo = 0').get(userId) as
    { id: string; fenix_user_id: string; session_ciphertext: string; last_sync: string | null } | undefined;
  if (!user?.session_ciphertext) throw new FenixError('Sessão Fênix não encontrada. Entre novamente.');
  const connection = db.prepare('SELECT id, owner_user_id, fenix_user_id, label, paused, webhook_enabled FROM fenix_connections WHERE data_user_id=?').get(userId) as
    { id: string; owner_user_id: string; fenix_user_id: string; label: string; paused: number; webhook_enabled: number } | undefined;
  if (connection?.paused) throw new FenixError('Esta conexão Fênix está pausada.');
  const localBuildingId = (remoteId: string) => connection ? `linked:${connection.id}:building:${remoteId}` : remoteId;
  const localProcessId = (source: string, remoteId: string) => connection ? `${source}:${connection.id}:${remoteId}` : `${source}:${remoteId}`;
  const jar = CookieJar.deserializeSync(JSON.parse(unseal(user.session_ciphertext)));
  const client = new FenixClient(jar);
  const requester = await client.get('/api/v1/detailsRequester') as any;
  const fenixUserId = String(first(requester, ['user.id', 'data.user.id', 'id'], user.fenix_user_id));
  if (connection && fenixUserId !== connection.fenix_user_id) {
    db.prepare("UPDATE fenix_connections SET status='reauth_required', updated_at=? WHERE id=?").run(new Date().toISOString(), connection.id);
    throw new FenixError('A sessão autenticada pertence a outra conta Fênix. Reconecte a conta correta.', 401);
  }
  const allBuildingRows = await allRecords(client, `/api/v1/usuarios/${encodeURIComponent(fenixUserId)}/edifications`, {});
  if (connection) {
    const upsertCatalog = db.prepare(`INSERT INTO fenix_connection_buildings (connection_id,remote_building_id,reference,municipality,selected,updated_at)
      VALUES (?,?,?,?,0,?) ON CONFLICT(connection_id,remote_building_id) DO UPDATE SET reference=excluded.reference, municipality=excluded.municipality, updated_at=excluded.updated_at`);
    const catalogOptions = mapFenixBuildingOptions(allBuildingRows);
    const municipalityById = new Map(catalogOptions.map((item) => [item.id, item.municipality]));
    const referenceById = new Map(catalogOptions.map((item) => [item.id, item.reference]));
    const updateCatalog = db.transaction(() => {
      for (const item of catalogOptions) upsertCatalog.run(connection.id, item.id, referenceById.get(item.id) || 'Edificação', municipalityById.get(item.id) || '', new Date().toISOString());
    });
    updateCatalog();
  }
  const selectedRemoteIds = connection
    ? new Set((db.prepare('SELECT remote_building_id FROM fenix_connection_buildings WHERE connection_id=? AND selected=1').all(connection.id) as Array<{ remote_building_id: string }>).map((item) => item.remote_building_id))
    : null;
  const buildingRows = connection ? allBuildingRows.filter((row) => selectedRemoteIds!.has(String(first(row, ['id', 'edificacao_id'], '')))) : allBuildingRows;
  const requestRows = await allRecords(client, '/api/v1/request', { tipo_lista: 'minhas_solicitacoes' });
  const projectRows = await allRecords(client, '/api/v1/technicalproject', {});
  const allBuildingOptions = mapFenixBuildingOptions(allBuildingRows);
  const allBuildingsById = new Map(allBuildingOptions.map((item) => [item.id, item]));
  const buildingIds = new Set(buildingRows.map((item) => String(first(item, ['id', 'edificacao_id'], ''))).filter(Boolean));
  const localBuildingIds = new Map([...buildingIds].map((remoteId) => [remoteId, localBuildingId(remoteId)]));
  const accountRequestsById = new Map<string, {
    id: string; processId: string; remoteId: string; remoteBuildingId: string; buildingId: string | null;
    buildingReference: string; municipality: string; protocol: string; requestNumber: string; protocolNumber: string; serviceType: string;
    status: string; renewal: string; event: string; protocolDate: string;
    notificationNumber: string; acpProtocol: string; avcbNumber: string; daeNumber: string; updatedAt: string;
  }>();
  const requestLabel = (source: any, keys: string[], fallback = '') => {
    const value = first(source, keys, fallback);
    return cleanLabel(value && typeof value === 'object'
      ? first(value, ['descricao', 'nome', 'name', 'label', 'numero', 'formatado'], fallback)
      : value);
  };
  for (const row of requestRows) {
    const remoteId = String(first(row, ['solicitacao_id', 'id', 'request_id'], ''));
    if (!remoteId) continue;
    const processRemoteId = String(first(row, ['id', 'solicitacao_id', 'request_id'], remoteId));
    const remoteBuildingId = processBuildingId(row);
    const building = allBuildingsById.get(remoteBuildingId);
    const serviceType = requestLabel(row, ['tipo_solicitacao_display', 'tipo_servico.descricao', 'tipo_solicitacao.descricao', 'tipo_solicitacao.nome', 'servico.nome', 'tipo_servico'], 'Solicitação');
    const rawRenewal = first(row, ['renovacao.descricao', 'renovacao.nome', 'tipo_renovacao.descricao', 'renovacao', 'is_renewal'], '');
    const renewalLabel = typeof rawRenewal === 'boolean' ? (rawRenewal ? 'Sim' : 'Não') : requestLabel(row, ['renovacao.descricao', 'renovacao.nome', 'tipo_renovacao.descricao', 'renovacao', 'is_renewal'], '');
    const renewalKey = renewalLabel.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');
    const renewal = /^(s|sim|true|1|yes)$/.test(renewalKey) ? 'Sim' : /^(n|nao|false|0|sem)$/.test(renewalKey) ? 'Não' : renewalLabel;
    const accountRequestId = `account-request:${userId}:${remoteId}`;
    const snapshot = {
      id: accountRequestId, processId: localProcessId('request', processRemoteId), remoteId, remoteBuildingId,
      buildingId: localBuildingIds.get(remoteBuildingId) || null,
      buildingReference: building?.reference || '', municipality: building?.municipality || '',
      protocol: cleanLabel(processProtocol(row)), serviceType: serviceType || 'Solicitação',
      requestNumber: String(first(row, ['n_solicitacao'], '') ?? ''),
      protocolNumber: String(first(row, ['n_protocolo_format'], '') ?? ''),
      status: requestLabel(row, ['status.descricao', 'status.name', 'status', 'situacao.descricao', 'situacao', 'etapa_atual'], 'Em acompanhamento'),
      renewal,
      event: requestLabel(row, ['evento.nome', 'evento.descricao', 'event.name', 'event', 'nome_evento'], ''),
      protocolDate: String(first(row, ['dt_protocolo', 'data_protocolo', 'created_at', 'protocol_date'], '')),
      notificationNumber: requestLabel(row, ['n_notificacao_format', 'numero_notificacao', 'n_notificacao', 'notification_number'], ''),
      acpProtocol: requestLabel(row, ['n_protocolo_acp', 'protocolo_acp', 'acp_protocol', 'projeto.num_projeto'], ''),
      avcbNumber: requestLabel(row, ['n_avcb', 'numero_avcb', 'avcb', 'avcb_number'], ''),
      daeNumber: requestLabel(row, ['n_dae', 'numero_dae', 'dae_numero', 'dae.number'], ''),
      updatedAt: String(first(row, ['updated_at', 'data_atualizacao', 'created_at', 'dt_protocolo'], new Date().toISOString()))
    };
    const current = accountRequestsById.get(snapshot.id);
    if (!current || (Date.parse(snapshot.updatedAt) || 0) >= (Date.parse(current.updatedAt) || 0)) accountRequestsById.set(snapshot.id, snapshot);
  }
  const accountRequestSnapshots = [...accountRequestsById.values()];
  const fetchedProcesses = [
    ...requestRows.map((row) => ({ ...row, __source: 'request' })),
    ...projectRows.map((row) => ({ ...row, __source: 'technicalproject' }))
  ];
  const latestByIdentity = new Map<string, any>();
  for (const row of fetchedProcesses) {
    const source = row.__source || 'process';
    const rawId = String(first(row, ['id', 'solicitacao_id', 'projeto_tecnico_id'], ''));
    if (!rawId) continue;
    const key = `${source}:${rawId}`;
    const current = latestByIdentity.get(key);
    const rowDate = Date.parse(String(first(row, ['dt_protocolo', 'updated_at', 'created_at'], ''))) || 0;
    const currentDate = current ? Date.parse(String(first(current, ['dt_protocolo', 'updated_at', 'created_at'], ''))) || 0 : -1;
    if (!current || rowDate >= currentDate) latestByIdentity.set(key, row);
  }
  const processRows = [...latestByIdentity.values()].filter((row) => {
    const buildingId = processBuildingId(row);
    return buildingId && buildingIds.has(buildingId);
  });
  const hadPriorSync = Boolean(user.last_sync);
  const selectedLocalBuildingIds = [...localBuildingIds.values()];
  const selectedIdSql = selectedLocalBuildingIds.map(() => '?').join(',');
  const previousProcesses = (connection
    ? selectedLocalBuildingIds.length ? db.prepare(`SELECT id, building_id, protocol, type, status, stage, updated_at, payload, remote_id FROM processes WHERE user_id=? AND source_connection_id=? AND building_id IN (${selectedIdSql})`).all(userId, connection.id, ...selectedLocalBuildingIds) : []
    : db.prepare('SELECT id, building_id, protocol, type, status, stage, updated_at, payload, remote_id FROM processes WHERE user_id = ?').all(userId)) as Array<{ id: string; building_id: string; protocol: string; type: string; status: string; stage: string; updated_at: string; payload: string; remote_id: string | null }>;
  const previousBuildingRows = (connection
    ? buildingIds.size ? db.prepare(`SELECT * FROM buildings WHERE user_id=? AND source_connection_id=? AND remote_id IN (${[...buildingIds].map(() => '?').join(',')})`).all(userId, connection.id, ...buildingIds) : []
    : db.prepare('SELECT * FROM buildings WHERE user_id=?').all(userId)) as Array<any>;
  const previousBuildings = new Map(previousBuildingRows.map((row) => [row.id, row]));
  const buildingNames = new Map(buildingRows.map((building) => [String(first(building, ['id', 'edificacao_id'], '')), cleanLabel(first(building, ['reference_name', 'nome', 'name', 'razao_social', 'nome_fantasia'], 'Edificação'))]));
  const currentStates: ProcessSyncState[] = [];
  for (const process of processRows) {
    const remoteBuildingId = processBuildingId(process);
    const buildingId = localBuildingIds.get(remoteBuildingId) || '';
    const rawId = String(first(process, ['id', 'solicitacao_id', 'projeto_tecnico_id'], ''));
    const id = rawId ? localProcessId(process.__source || 'process', rawId) : '';
    if (!id || !buildingIds.has(remoteBuildingId)) continue;
    const status = cleanLabel(processStatus(process));
    const stage = cleanLabel(String(first(process, ['etapa_atual', 'fase', 'stage'], status)));
    const protocol = cleanLabel(processProtocol(process));
    currentStates.push({
      id, buildingId, buildingReference: buildingNames.get(remoteBuildingId) || 'Edificação acompanhada', protocol,
      type: cleanLabel(`${process.__source === 'request' ? 'Solicitação' : 'Projeto técnico'}${first(process, ['tipo_solicitacao_display', 'tipo_solicitacao', 'sigla'], '') ? ` · ${first(process, ['tipo_solicitacao_display', 'tipo_solicitacao', 'sigla'], '')}` : ''}`),
      status, stage, payload: JSON.stringify(safeProcessPayload(process))
    });
  }
  const previousStates: ProcessSyncState[] = previousProcesses.map((item) => ({
    id: item.id, buildingId: item.building_id,
    buildingReference: previousBuildings.get(item.building_id)?.reference || 'Edificação acompanhada',
    protocol: item.protocol, type: item.type, status: item.status, stage: item.stage, payload: item.payload
  }));
  const changes = hadPriorSync ? detectProcessChanges(previousStates, currentStates) : [];
  const now = new Date().toISOString();
  const webhookUrl = connection && !connection.webhook_enabled ? '' : getSetting(WEBHOOK_SETTING);
  const webhookEvents: ProcessWebhookPayload[] = [];
  const currentBuildingSnapshots = new Map<string, Record<string, unknown>>();
  for (const row of buildingRows) {
    const remoteId = String(first(row, ['id', 'edificacao_id'], ''));
    const id = localBuildingIds.get(remoteId) || '';
    if (!remoteId || !id) continue;
    currentBuildingSnapshots.set(id, {
      id, reference: cleanLabel(first(row, ['reference_name', 'nome', 'name', 'razao_social', 'nome_fantasia'], `Edificação ${id}`)),
      municipality: cleanLabel(first(row, ['address.county', 'county', 'municipio.nome', 'municipality', 'cidade'], '')),
      address: cleanLabel(first(row, ['address.public_place', 'address.logradouro', 'logradouro'], '')),
      area: Number(first(row, ['total_area', 'building_area', 'area'], '0')) || 0,
      floors: Number(first(row, ['number_floors', 'pavimentos'], '0')) || 0,
      height: cleanLabel(first(row, ['height'], '')), payload: safeBuildingPayload(row), snapshotComplete: true
    });
  }
  const currentProcessSnapshots = new Map<string, Record<string, unknown>>();
  for (const process of currentStates) {
    const raw = processRows.find((row) => localProcessId(row.__source || 'process', String(first(row, ['id', 'solicitacao_id', 'projeto_tecnico_id'], ''))) === process.id);
    currentProcessSnapshots.set(process.id, {
      id: process.id, buildingId: process.buildingId, protocol: process.protocol, type: process.type,
      status: process.status, stage: process.stage,
      updatedAt: String(first(raw, ['updated_at', 'data_atualizacao', 'created_at'], now)),
      payload: JSON.parse(process.payload)
    });
  }
  const parseStoredObject = (value: string | null | undefined) => {
    try { const parsed = JSON.parse(value || '{}'); return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {}; }
    catch { return {}; }
  };
  const oldBuildingSnapshot = (row: any): Record<string, unknown> | undefined => {
    if (!row) return undefined;
    const storedPayload = parseStoredObject(row.payload);
    const snapshotComplete = Object.keys(storedPayload).length > 0;
    return {
      id: row.id, reference: cleanLabel(row.reference), municipality: cleanLabel(row.municipality), address: cleanLabel(row.address),
      area: row.area, floors: row.floors, height: cleanLabel(row.height), payload: storedPayload, snapshotComplete,
      ...(!snapshotComplete ? { snapshotNote: 'O snapshot bruto da edificação não era persistido nesta versão; somente os campos estruturados disponíveis foram recuperados.' } : {})
    };
  };
  const newSnapshot = (building: Record<string, unknown> | undefined, process: Record<string, unknown> | null) => ({
    building: building || { snapshotComplete: false, snapshotNote: 'A edificação ainda não existia no snapshot anterior conhecido pelo painel.' }, process
  });
  const changedFields = (before: ProcessWebhookPayload['before'], after: ProcessWebhookPayload['after']) => {
    const flatten = (prefix: string, value: unknown, output: Record<string, unknown>) => {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        for (const [key, nested] of Object.entries(value as Record<string, unknown>)) flatten(prefix ? `${prefix}.${key}` : key, nested, output);
      } else output[prefix] = value;
    };
    const oldFields: Record<string, unknown> = {}; const newFields: Record<string, unknown> = {};
    flatten('', before, oldFields);
    flatten('', after, newFields);
    return [...new Set([...Object.keys(oldFields), ...Object.keys(newFields)])]
      .filter((field) => JSON.stringify(oldFields[field]) !== JSON.stringify(newFields[field]))
      .map((field) => ({ field, before: oldFields[field] ?? null, after: newFields[field] ?? null }));
  };
  const upsertBuilding = db.prepare(`INSERT INTO buildings
    (id, user_id, source_connection_id, remote_id, reference, municipality, address, area, floors, height, payload, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET reference=excluded.reference, municipality=excluded.municipality,
      address=excluded.address, area=excluded.area, floors=excluded.floors, height=excluded.height,
      payload=excluded.payload, updated_at=excluded.updated_at, source_connection_id=excluded.source_connection_id, remote_id=excluded.remote_id`);
  const upsertProcess = db.prepare(`INSERT INTO processes
    (id, user_id, source_connection_id, remote_id, building_id, protocol, type, status, stage, notified_by, updated_at, payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET building_id=excluded.building_id, protocol=excluded.protocol,
      type=excluded.type, status=excluded.status, stage=excluded.stage, updated_at=excluded.updated_at,
      notified_by=excluded.notified_by, payload=excluded.payload, source_connection_id=excluded.source_connection_id, remote_id=excluded.remote_id`);
  const upsertAccountRequest = db.prepare(`INSERT INTO fenix_account_requests
    (id, user_id, source_connection_id, process_id, remote_id, remote_building_id, building_id, building_reference, municipality,
      protocol, request_number, protocol_number, service_type, status, renewal, event, protocol_date, notification_number, acp_protocol, avcb_number, dae_number, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET remote_id=excluded.remote_id, remote_building_id=excluded.remote_building_id,
      process_id=excluded.process_id, building_id=excluded.building_id, building_reference=excluded.building_reference, municipality=excluded.municipality,
      protocol=excluded.protocol, request_number=excluded.request_number, protocol_number=excluded.protocol_number,
      service_type=excluded.service_type, status=excluded.status, renewal=excluded.renewal,
      event=excluded.event, protocol_date=excluded.protocol_date, notification_number=excluded.notification_number,
      acp_protocol=excluded.acp_protocol, avcb_number=excluded.avcb_number, dae_number=excluded.dae_number,
      updated_at=excluded.updated_at, source_connection_id=excluded.source_connection_id`);
  const sync = db.transaction(() => {
    if (connection) {
      db.prepare('DELETE FROM fenix_account_requests WHERE user_id=? AND source_connection_id=?').run(userId, connection.id);
      if (selectedLocalBuildingIds.length) {
        db.prepare(`DELETE FROM processes WHERE user_id=? AND source_connection_id=? AND building_id IN (${selectedIdSql})`)
          .run(userId, connection.id, ...selectedLocalBuildingIds);
      }
    } else {
      db.prepare('DELETE FROM fenix_account_requests WHERE user_id=? AND source_connection_id IS NULL').run(userId);
      db.prepare('DELETE FROM processes WHERE user_id = ?').run(userId);
      db.prepare('DELETE FROM buildings WHERE user_id = ?').run(userId);
    }
    for (const building of buildingRows) {
      const remoteId = String(first(building, ['id', 'edificacao_id'], ''));
      const id = localBuildingIds.get(remoteId) || '';
      if (!remoteId || !id) continue;
      upsertBuilding.run(...([id, userId, connection?.id || null, connection ? remoteId : null,
        String(first(building, ['reference_name', 'nome', 'name', 'razao_social', 'nome_fantasia'], `Edificação ${id}`)),
        String(first(building, ['address.county', 'county', 'municipio.nome', 'municipality', 'cidade'], '')),
        String(first(building, ['address.public_place', 'address.logradouro', 'logradouro'], '')),
        String(Number(first(building, ['total_area', 'building_area', 'area'], '0')) || 0),
        String(Number(first(building, ['number_floors', 'pavimentos'], '0')) || 0),
        String(first(building, ['height'], '')), JSON.stringify(safeBuildingPayload(building)), now] as any[]));
    }
    for (const process of processRows) {
      const remoteBuildingId = processBuildingId(process);
      const buildingId = localBuildingIds.get(remoteBuildingId) || '';
      const remoteId = String(first(process, ['id', 'solicitacao_id', 'projeto_tecnico_id'], ''));
      const id = remoteId ? localProcessId(process.__source || 'process', remoteId) : '';
      if (!id || !buildingIds.has(remoteBuildingId)) continue;
      upsertProcess.run(id, userId, connection?.id || null, connection ? remoteId : null, buildingId, processProtocol(process),
        `${process.__source === 'request' ? 'Solicitação' : 'Projeto técnico'}${first(process, ['tipo_solicitacao_display', 'tipo_solicitacao', 'sigla'], '') ? ` · ${first(process, ['tipo_solicitacao_display', 'tipo_solicitacao', 'sigla'], '')}` : ''}`,
        processStatus(process), String(first(process, ['etapa_atual', 'fase', 'stage'], processStatus(process))),
        process.__source === 'request' ? cleanLabel(first(process, ['notificado_por', 'previous_request_notificado_por'], '')) : '',
        String(first(process, ['updated_at', 'data_atualizacao', 'created_at'], now)), JSON.stringify(safeProcessPayload(process)));
    }
    for (const request of accountRequestSnapshots) {
      upsertAccountRequest.run(request.id, userId, connection?.id || null, request.processId, request.remoteId, request.remoteBuildingId,
        request.buildingId, request.buildingReference, request.municipality, request.protocol, request.requestNumber, request.protocolNumber, request.serviceType,
        request.status, request.renewal, request.event, request.protocolDate, request.notificationNumber,
        request.acpProtocol, request.avcbNumber, request.daeNumber, request.updatedAt);
    }
    const insertNotification = db.prepare('INSERT OR IGNORE INTO notifications (user_id, building_id, process_id, dedupe_key, title, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    for (const change of changes) {
      const source = currentStates.find((item) => item.id === change.processId);
      const protocolKey = source?.protocol.trim().toLocaleLowerCase('pt-BR').replace(/\s+/g, '');
      const dedupeKey = protocolKey && protocolKey !== '—' && protocolKey !== '-'
        ? `${change.buildingId}:${protocolKey}` : `${change.buildingId}:${change.processId}`;
      const inserted = insertNotification.run(userId, change.buildingId, change.processId, dedupeKey, change.title, change.message, now);
      // The SQLite insert is the idempotency gate: only the sync that creates a
      // notification event is allowed to trigger its webhook delivery.
      if (inserted.changes) enqueuePushDelivery(connection?.owner_user_id || userId, Number(inserted.lastInsertRowid), now);
      if (inserted.changes && webhookUrl && source) {
        const currentProcess = currentProcessSnapshots.get(change.processId);
        if (!currentProcess) continue;
        const oldRow = previousProcesses.find((item) => item.id === change.processId);
        const oldProcess = oldRow ? {
          id: oldRow.id, buildingId: oldRow.building_id, protocol: oldRow.protocol, type: oldRow.type,
          status: oldRow.status, stage: oldRow.stage, updatedAt: oldRow.updated_at,
          payload: parseStoredObject(oldRow.payload)
        } : null;
        const oldBuildingRow = previousBuildings.get(oldRow?.building_id || change.buildingId);
        const before = newSnapshot(oldBuildingSnapshot(oldBuildingRow), oldProcess);
        const after = newSnapshot(currentBuildingSnapshots.get(change.buildingId), currentProcess) as ProcessWebhookPayload['after'];
        webhookEvents.push({
          ...(connection ? { sourceAccount: { id: connection.id, label: connection.label } } : {}),
          before, after,
          changes: {
            eventId: randomUUID(), event: oldProcess ? 'process.updated' : 'process.created',
            title: change.title, message: change.message, occurredAt: now,
            fields: changedFields(before, after)
          }
        });
      }
    }
    db.prepare('UPDATE users SET fenix_user_id = ?, last_sync = ? WHERE id = ?').run(fenixUserId, now, userId);
  });
  sync();
  db.prepare(`UPDATE users SET session_ciphertext = ? WHERE id = ?`).run(seal(JSON.stringify(jar.serializeSync())), userId);
  if (connection) db.prepare("UPDATE fenix_connections SET status='active', updated_at=? WHERE id=?").run(now, connection.id);
  if (webhookUrl) {
    for (const event of webhookEvents) {
      void addProcessDocumentsToWebhook(userId, event)
        .then((enrichedEvent) => deliverWebhookLogged(connection?.owner_user_id || userId, webhookUrl, enrichedEvent, process.env.NODE_ENV === 'production', 'automatic', undefined, connection?.id || null))
        .catch((error) => {
          const status = error instanceof Error && /^Webhook retornou HTTP \d+\.$/.test(error.message)
            ? error.message.replace(/\D/g, '') : 'falha de rede ou validação';
          console.warn(`Entrega do webhook de notificações falhou (${status}).`);
        });
    }
  }
  return { buildings: buildingRows.length, processes: processRows.length, requests: accountRequestSnapshots.length, changes: changes.length, completedAt: now };
}

export function newLocalId() { return randomUUID(); }
export function newSessionId() { return randomBytes(32).toString('base64url'); }
export function saveCookieJar(jar: CookieJar) { return seal(JSON.stringify(jar.serializeSync())); }

export function inspectFenixSessionCookie(sessionCiphertext: string | null): { expired: boolean; expiresAt: string | null } {
  if (!sessionCiphertext) return { expired: true, expiresAt: null };
  try {
    const raw = JSON.parse(unseal(sessionCiphertext));
    const jar = CookieJar.deserializeSync(raw);
    const cookies = jar.getCookiesSync(FENIX_ORIGIN);
    const sessionCookie = cookies.find((item) => {
      const key = item.key.toLowerCase();
      return key.includes('fenix_cbmba_session') || key.includes('cookiesession1') || key.includes('session');
    }) || cookies.find((item) => item.key.toLowerCase().includes('xsrf'));

    if (!sessionCookie) {
      return { expired: cookies.length === 0, expiresAt: null };
    }

    if (sessionCookie.expires && sessionCookie.expires !== 'Infinity') {
      const expDate = sessionCookie.expires instanceof Date ? sessionCookie.expires : new Date(sessionCookie.expires);
      if (Number.isFinite(expDate.getTime())) {
        const expiresAt = expDate.toISOString();
        const expired = expDate.getTime() <= Date.now();
        return { expired, expiresAt };
      }
    }
    return { expired: false, expiresAt: null };
  } catch {
    return { expired: true, expiresAt: null };
  }
}

export async function lookupFenixCnae(
  userId: string,
  rawCode: string
): Promise<{ cnae: string; atividade_economica: string; risk: number; division_group_id?: number; occupation_group_id?: number }> {
  const clean = rawCode.replace(/\D/g, '');
  if (!clean || clean.length < 5) {
    throw new FenixError('Código CNAE inválido.', 400);
  }

  const user = db.prepare('SELECT demo, session_ciphertext FROM users WHERE id = ?').get(userId) as
    | { demo: number; session_ciphertext: string | null }
    | undefined;
  if (!user) throw new FenixError('Usuário não encontrado.', 404);

  if (user.demo || !user.session_ciphertext) {
    if (clean === '4754701') {
      return { cnae: '4754701', atividade_economica: 'Comércio varejista de móveis', risk: 300, division_group_id: 6, occupation_group_id: 3 };
    }
    if (clean === '1091102') {
      return { cnae: '1091102', atividade_economica: 'Fabricação de produtos de padaria e confeitaria', risk: 300, division_group_id: 1, occupation_group_id: 1 };
    }
    if (clean === '4731800') {
      return { cnae: '4731800', atividade_economica: 'Comércio varejista de combustíveis para veículos automotores', risk: 800, division_group_id: 20, occupation_group_id: 7 };
    }
    return { cnae: clean, atividade_economica: 'Atividade comercial e serviços', risk: 300 };
  }

  const client = await fenixClientForUser(userId);
  const result = (await client.get('/api/v1/cnaes', { categoria: 'codigo', codigo: clean })) as any;
  const list = Array.isArray(result) ? result : Array.isArray(result?.data) ? result.data : [];
  if (list.length === 0) {
    throw new FenixError(`CNAE ${clean} não encontrado na base do Fênix.`, 404);
  }
  const item = list[0];
  return {
    cnae: String(item.codigo || clean),
    atividade_economica: String(item.descricao || ''),
    risk: Number(item.risco) || 300,
    division_group_id: item.division?.id,
    occupation_group_id: item.division?.group_occupation_id
  };
}

export async function submitFenixTechnicalProject(
  userId: string,
  payload: Record<string, unknown>,
  onProjectId?: (result: { id: number; num_projeto: string; edificacao_id?: number; solicitacao_id?: number }) => void
): Promise<
  | { verification: 'confirmed'; result: { id: number; num_projeto: string; edificacao_id?: number; solicitacao_id?: number } }
  | { verification: 'pending'; result?: Partial<{ id: number; num_projeto: string; edificacao_id?: number; solicitacao_id?: number }>; error: string }
> {
  const user = db.prepare('SELECT demo, session_ciphertext FROM users WHERE id = ?').get(userId) as
    | { demo: number; session_ciphertext: string | null }
    | undefined;
  if (!user) throw new FenixError('Usuário não encontrado.', 404);

  if (user.demo) {
    const fakeId = Math.floor(80000 + Math.random() * 19000);
    const fakeZip = (payload.address as any)?.zip_code || '00000000';
    return { verification: 'confirmed', result: {
      id: fakeId,
      num_projeto: `DEMO-${fakeId}/${fakeZip}/${new Date().getFullYear()}`,
      edificacao_id: Math.floor(90000 + Math.random() * 10000),
      solicitacao_id: Math.floor(190000 + Math.random() * 10000)
    } };
  }

  const client = await fenixClientForUser(userId);
  let response: any;
  try {
    response = await client.post('/api/v1/technicalproject', payload) as any;
  } catch (error) {
    // A network failure or server error can happen after Fênix accepted the
    // write. Keep the draft locked for read-after-write verification instead
    // of allowing a second POST.
    if (error instanceof FenixError && error.status !== undefined && error.status >= 400 && error.status < 500 && ![408, 409, 425, 429].includes(error.status)) throw error;
    return {
      verification: 'pending',
      error: 'O resultado do envio ao Fênix ficou incerto. Consulte a confirmação antes de tentar novamente.'
    };
  }

  const data = response?.data?.technicalproject ?? response?.data?.projeto_tecnico ?? response?.data ?? response;
  const rawId = first(data, ['id', 'projeto_tecnico_id', 'technical_project_id'], null);
  const projectId = Number(rawId);
  const partialResult = {
    ...(Number.isSafeInteger(projectId) && projectId > 0 ? { id: projectId } : {}),
    num_projeto: String(first(data, ['num_projeto', 'n_projeto', 'numero_projeto'], '')),
    ...(Number(first(data, ['edificacao_id', 'edification_id'], 0)) > 0 ? { edificacao_id: Number(first(data, ['edificacao_id', 'edification_id'], 0)) } : {}),
    ...(Number(first(data, ['solicitacao_id', 'solicitacao.id'], 0)) > 0 ? { solicitacao_id: Number(first(data, ['solicitacao_id', 'solicitacao.id'], 0)) } : {})
  };
  if (!partialResult.id) {
    return {
      verification: 'pending', result: partialResult,
      error: 'O Fênix respondeu ao envio sem um ID de projeto verificável. Consulte a confirmação antes de tentar novamente.'
    };
  }

  const result = partialResult as { id: number; num_projeto: string; edificacao_id?: number; solicitacao_id?: number };
  try { onProjectId?.(result); } catch { /* read-after-write must still run after an accepted POST */ }

  try {
    const expectedBuildingId = Number(payload.edificacao_id);
    const expected = {
      ...result,
      ...(Number.isSafeInteger(expectedBuildingId) && expectedBuildingId > 0 ? { edificacao_id: expectedBuildingId } : {})
    };
    const verified = await verifyFenixTechnicalProjectSubmission(userId, result.id, expected);
    if (String(payload.edificacao_id || '').toLowerCase() === 'new' && !(Number(verified.edificacao_id) > 0)) {
      throw new FenixError('O Fênix confirmou o Projeto Técnico, mas a leitura não informou o ID da nova edificação vinculada.', 409);
    }
    return { verification: 'confirmed', result: { ...result, ...verified } };
  } catch {
    return {
      verification: 'pending', result,
      error: 'O projeto foi aceito pelo Fênix, mas a leitura de confirmação ainda não comprovou o cadastro. Consulte novamente antes de tentar qualquer novo envio.'
    };
  }
}

function normalizedTechnicalProjectResult(value: any, fallbackId?: number) {
  let project = value?.data?.technicalproject ?? value?.data?.projeto_tecnico ?? value?.data ?? value;
  if (project?.technicalproject && typeof project.technicalproject === 'object') project = project.technicalproject;
  if (project?.projeto_tecnico && typeof project.projeto_tecnico === 'object') project = project.projeto_tecnico;
  if (!project || typeof project !== 'object' || Array.isArray(project) || Object.keys(project).length === 0) {
    throw new FenixError('O Fênix ainda não confirmou o Projeto Técnico.', 404);
  }
  const rawId = first(project, ['id', 'projeto_tecnico_id', 'technical_project_id'], fallbackId);
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0 || (fallbackId && id !== fallbackId)) {
    throw new FenixError('A leitura do Fênix não corresponde ao ID do Projeto Técnico enviado.', 409);
  }
  const rawRequestId = first(project, ['solicitacao_id', 'solicitacao_atual.id', 'request_id'], null);
  const rawBuildingId = first(project, ['edificacao_id', 'edificacao.id', 'edification_id', 'edification.id'], null);
  return {
    id,
    num_projeto: String(first(project, ['num_projeto', 'n_projeto', 'numero_projeto'], '')),
    ...(Number(rawBuildingId) > 0 ? { edificacao_id: Number(rawBuildingId) } : {}),
    ...(Number(rawRequestId) > 0 ? { solicitacao_id: Number(rawRequestId) } : {})
  };
}

export async function verifyFenixTechnicalProjectSubmission(
  userId: string,
  projectId: number,
  expected?: Partial<{ id: number; num_projeto: string; edificacao_id: number; solicitacao_id: number }>
) {
  if (!Number.isSafeInteger(projectId) || projectId <= 0) throw new FenixError('ID do Projeto Técnico inválido para verificação.', 400);
  const client = await fenixClientForUser(userId);
  const response = await client.get(`/api/v1/projetos-tecnicos/${encodeURIComponent(String(projectId))}`);
  const verified = normalizedTechnicalProjectResult(response, projectId);
  if (expected?.num_projeto && expected.num_projeto !== verified.num_projeto) {
    throw new FenixError('O número do Projeto Técnico retornado pelo Fênix não corresponde ao envio.', 409);
  }
  for (const relation of ['edificacao_id', 'solicitacao_id'] as const) {
    const expectedId = Number(expected?.[relation]);
    if (!Number.isSafeInteger(expectedId) || expectedId <= 0) continue;
    const verifiedId = Number(verified[relation]);
    if (!Number.isSafeInteger(verifiedId) || verifiedId !== expectedId) {
      throw new FenixError(`A leitura do Fênix não confirmou o vínculo ${relation} do Projeto Técnico.`, 409);
    }
  }
  return verified;
}

export async function findFenixTechnicalProjectIdByNumber(userId: string, projectNumber: string): Promise<number | null> {
  const expected = projectNumber.trim();
  if (!expected) return null;
  const client = await fenixClientForUser(userId);
  const rows = await allRecords(client, '/api/v1/technicalproject', {});
  const matches = rows.filter((row) => String(first(row, ['num_projeto', 'n_projeto', 'numero_projeto'], '')).trim() === expected);
  if (matches.length !== 1) return null;
  const id = Number(first(matches[0], ['id', 'projeto_tecnico_id', 'technical_project_id'], 0));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

