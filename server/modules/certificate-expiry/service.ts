import { randomUUID } from 'node:crypto';
import { HttpError } from '../../core/errors.js';
import { DIGEST_EVENT, type AccountRef, type CertificateExpiryRepository, type DeliverySource, type DeliveryState, type DigestItemRecord } from './repository.js';

export const MAX_AUTOMATIC_ATTEMPTS = 4;
export const IMMEDIATE_RETRY_MS = 250;
const SCHEDULED_RETRY_BASE_MS = 30 * 60_000;
const SCHEDULED_RETRY_MAX_MS = 6 * 60 * 60_000;
const TRANSIENT_HTTP_STATUS = new Set([408, 425, 429]);
const TRANSIENT_ERROR_CODES = ['ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'ECONNREFUSED', 'EHOSTUNREACH', 'ENETUNREACH'];

export type CertificateExpirySettings = { days: number[]; time: string; timeZone: string; includePrimary: boolean };

export const DEFAULT_SETTINGS: CertificateExpirySettings = { days: [30], time: '08:00', timeZone: 'America/Bahia', includePrimary: false };

export type CertificateExpiryItem = DigestItemRecord & { buildingName: string; protocol: string; daysRemaining: number };

type ProcessRow = { processId: string; protocol: string; type: string; payload: string; buildingId: string; buildingName: string };

const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export function isValidTimeZone(value: string) {
  if (!/^(?:UTC|GMT|[A-Za-z][A-Za-z0-9._+-]*(?:\/[A-Za-z0-9._+-]+)+)$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function parseSettings(value: unknown): CertificateExpirySettings {
  if (!isRecord(value)) throw new HttpError(400, 'Informe os dias, horário, fuso e opt-in da conta principal.');
  const { days, time, timeZone, includePrimary } = value;
  if (!Array.isArray(days) || days.length > 20 || days.some((day) => !Number.isSafeInteger(day) || day <= 0)) {
    throw new HttpError(400, 'Os dias devem ser números inteiros positivos, com no máximo 20 opções.');
  }
  const list = days as number[];
  if (new Set(list).size !== list.length) throw new HttpError(400, 'Os dias de antecedência não podem se repetir.');
  if (list.some((day, index) => index > 0 && list[index - 1]! >= day)) throw new HttpError(400, 'Ordene os dias de antecedência do menor para o maior.');
  if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new HttpError(400, 'Informe o horário local no formato HH:mm.');
  if (typeof timeZone !== 'string' || !isValidTimeZone(timeZone)) throw new HttpError(400, 'Informe um fuso horário IANA válido.');
  if (typeof includePrimary !== 'boolean') throw new HttpError(400, 'Informe se a conta principal participa dos avisos.');
  return { days: [...list], time, timeZone, includePrimary };
}

export function settingsFromStored(value: string | undefined): CertificateExpirySettings {
  try {
    if (value) return parseSettings(JSON.parse(value));
  } catch {}
  return { ...DEFAULT_SETTINGS, days: [...DEFAULT_SETTINGS.days] };
}

export function localDateTimeAt(date: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return { localDate: `${parts.year}-${parts.month}-${parts.day}`, minutesOfDay: Number(parts.hour) * 60 + Number(parts.minute) };
}

export function isDigestDue(now: Date, settings: CertificateExpirySettings) {
  const [hour, minute] = settings.time.split(':').map(Number) as [number, number];
  return localDateTimeAt(now, settings.timeZone).minutesOfDay >= hour * 60 + minute;
}

export function daysBetween(fromDate: string, toDate: string) {
  return (Date.parse(`${toDate}T00:00:00.000Z`) - Date.parse(`${fromDate}T00:00:00.000Z`)) / 86_400_000;
}

function officialDate(value: unknown) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (year < 1000 || parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) return null;
  if (value.includes('T') && !Number.isFinite(Date.parse(value))) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function certificateType(...labels: Array<string | null | undefined>): 'AVCB' | 'CLCB' | null {
  const text = labels.filter(Boolean).join(' ').normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');
  const avcb = /(?:^|[^a-z0-9])avcb(?:[^a-z0-9]|$)/.test(text);
  const clcb = /(?:^|[^a-z0-9])clcb(?:[^a-z0-9]|$)/.test(text);
  return avcb === clcb ? null : avcb ? 'AVCB' : 'CLCB';
}

const clean = (value: unknown, max: number) => typeof value === 'string' ? value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) : '';

function officialMeta(payloadText: string) {
  try {
    const payload: unknown = JSON.parse(payloadText);
    const meta = isRecord(payload) && isRecord(payload.fenixMeta) ? payload.fenixMeta : null;
    return { validUntil: officialDate(meta?.dataValidade), slug: typeof meta?.tipoSolicitacaoSlug === 'string' ? meta.tipoSolicitacaoSlug : null };
  } catch {
    return { validUntil: null, slug: null };
  }
}

export function buildItems(rows: ProcessRow[], settings: CertificateExpirySettings, localDate: string): CertificateExpiryItem[] {
  const items: CertificateExpiryItem[] = [];
  for (const row of rows) {
    const meta = officialMeta(row.payload);
    const type = certificateType(row.type, meta.slug);
    if (!type || !meta.validUntil) continue;
    const daysRemaining = daysBetween(localDate, meta.validUntil);
    if (!settings.days.includes(daysRemaining)) continue;
    items.push({
      buildingId: clean(row.buildingId, 120), processId: clean(row.processId, 120), buildingName: clean(row.buildingName, 80) || 'Edificação sem referência',
      protocol: clean(row.protocol, 120), certificateType: type, validUntil: meta.validUntil, daysRemaining, thresholdDays: daysRemaining
    });
  }
  return items.sort((a, b) => a.thresholdDays - b.thresholdDays || a.certificateType.localeCompare(b.certificateType) || a.protocol.localeCompare(b.protocol));
}

export const idempotencyKey = (eventId: string) => `fenix-certificate-expiry:${eventId}`;

export function classifyFailure(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  const status = /^Webhook retornou HTTP (\d+)\.$/.exec(message)?.[1];
  if (status) {
    const httpStatus = Number(status);
    return { httpStatus, safeError: `Webhook retornou HTTP ${httpStatus}.` };
  }
  const code = error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' ? error.code : '';
  if (TRANSIENT_ERROR_CODES.includes(code)) return { httpStatus: null, safeError: `Falha de rede no webhook (${code}).` };
  return { httpStatus: null, safeError: 'Falha de entrega do webhook.' };
}

export function isTransientFailure(httpStatus: number | null, lastError: string) {
  if (httpStatus !== null) return TRANSIENT_HTTP_STATUS.has(httpStatus) || (httpStatus >= 500 && httpStatus <= 599);
  return TRANSIENT_ERROR_CODES.some((code) => lastError === `Falha de rede no webhook (${code}).`);
}

export function scheduledRetryDelayMs(automaticAttempts: number) {
  return Math.min(SCHEDULED_RETRY_BASE_MS * 2 ** Math.max(0, automaticAttempts - 2), SCHEDULED_RETRY_MAX_MS);
}

export function isRetryDue(state: DeliveryState, now: Date, inFlight: boolean) {
  if (inFlight || state.status === 'delivered' || state.automaticAttempts >= MAX_AUTOMATIC_ATTEMPTS) return false;
  if (state.automaticAttempts === 0) return state.status === 'sending';
  if (state.status === 'failed' && !isTransientFailure(state.lastHttpStatus, state.lastError)) return false;
  const last = Date.parse(state.lastAttemptAt ?? '');
  return Number.isFinite(last) && now.getTime() >= last + scheduledRetryDelayMs(state.automaticAttempts);
}

export type ServiceDeps = {
  send: (url: string, payload: object, idempotencyKey: string) => Promise<void>;
  validateUrl: (url: string) => Promise<unknown>;
  sleep: (ms: number) => Promise<void>;
};

export function createService(repo: CertificateExpiryRepository, deps: ServiceDeps) {
  const inFlight = new Set<string>();
  let ticking = false;

  async function attempt(ownerUserId: string, deliveryId: number, source: DeliverySource, now = new Date()) {
    const key = `${ownerUserId}:${deliveryId}`;
    if (inFlight.has(key)) return { delivered: false, error: 'Este envio já está em andamento.' };
    const url = repo.getWebhookUrl();
    if (!url) return { delivered: false, error: 'Configure o webhook antes de enviar.' };
    inFlight.add(key);
    try {
      const payload = repo.getDeliveryPayload(ownerUserId, deliveryId);
      if (!payload) return { delivered: false, error: 'O envio não foi encontrado.' };
      for (;;) {
        const attemptAt = now.toISOString();
        const claimed = repo.claimAttempt(ownerUserId, deliveryId, source, MAX_AUTOMATIC_ATTEMPTS, attemptAt);
        if (!claimed) return { delivered: false, error: 'Este envio não pode ser tentado agora.' };
        try {
          await deps.send(url, payload, idempotencyKey(payload.eventId));
          repo.recordSuccess(ownerUserId, deliveryId, source, attemptAt);
          return { delivered: true, error: null as string | null };
        } catch (error) {
          const failure = classifyFailure(error);
          repo.recordFailure(ownerUserId, deliveryId, source, attemptAt, failure.httpStatus, failure.safeError);
          const immediateRetry = source === 'automatic' && claimed.automaticAttempts === 1 && isTransientFailure(failure.httpStatus, failure.safeError);
          if (!immediateRetry) return { delivered: false, error: failure.safeError };
          await deps.sleep(IMMEDIATE_RETRY_MS);
        }
      }
    } finally {
      inFlight.delete(key);
    }
  }

  async function dispatchOwner(ownerUserId: string, settings: CertificateExpirySettings, now: Date) {
    for (const state of repo.listDigestDeliveries(ownerUserId)) {
      if (isRetryDue(state, now, inFlight.has(`${ownerUserId}:${state.id}`))) await attempt(ownerUserId, state.id, 'automatic', now);
    }
    if (settings.days.length === 0 || !isDigestDue(now, settings)) return;
    const { localDate } = localDateTimeAt(now, settings.timeZone);
    const accounts: AccountRef[] = [
      ...(settings.includePrimary ? [{ key: 'primary', dataUserId: ownerUserId, connectionId: null }] : []),
      ...repo.listEligibleConnections(ownerUserId)
    ];
    for (const account of accounts) {
      if (repo.digestExists(ownerUserId, account.key, localDate) || !repo.lastSyncSucceeded(account.dataUserId)) continue;
      const items = buildItems(repo.listCertificateRows(account), settings, localDate);
      if (items.length === 0) continue;
      const accountLabel = account.connectionId ? 'Conta conectada' : 'Conta principal';
      const created = repo.createDigest({
        ownerUserId, account, localDate, timeZone: settings.timeZone, occurredAt: now.toISOString(), items,
        buildPayload: (fresh) => {
          const eventId = randomUUID();
          const title = 'Aviso de validade de certificado AVCB/CLCB';
          const message = `${fresh.length} certificado(s) atingem o prazo configurado em ${localDate}.`;
          return {
            eventId, title, message, accountLabel,
            payload: {
              event: DIGEST_EVENT, eventId, title, message, occurredAt: now.toISOString(), localDate, timeZone: settings.timeZone,
              account: { reference: account.key, label: accountLabel },
              certificates: fresh.map(({ buildingId, buildingName, protocol, certificateType, validUntil, daysRemaining, thresholdDays }) => ({
                buildingId, buildingName, protocol, certificateType, validUntil, daysRemaining, thresholdDays
              }))
            }
          };
        }
      });
      if (created) await attempt(ownerUserId, created.deliveryId, 'automatic', now);
    }
  }

  return {
    getSettings: () => settingsFromStored(repo.getSettingsJson()),

    saveSettings(value: unknown) {
      const settings = parseSettings(value);
      repo.saveSettingsJson(JSON.stringify(settings));
      return settings;
    },

    async tick(now: Date) {
      if (ticking || !repo.getWebhookUrl()) return;
      ticking = true;
      try {
        const settings = settingsFromStored(repo.getSettingsJson());
        for (const ownerUserId of repo.listOwnerIds()) await dispatchOwner(ownerUserId, settings, now);
      } finally {
        ticking = false;
      }
    },

    hasDedicatedWebhook: () => repo.hasDedicatedWebhookUrl(),

    async saveDedicatedWebhook(value: unknown) {
      const url = typeof value === 'string' ? value.trim() : '';
      if (url.length > 2048) throw new HttpError(400, 'A URL do webhook excede o limite de 2.048 caracteres.');
      try {
        await deps.validateUrl(url);
      } catch (error) {
        throw new HttpError(400, error instanceof Error ? error.message : 'URL de webhook inválida.');
      }
      repo.saveDedicatedWebhookUrl(url);
    },

    removeDedicatedWebhook: () => repo.deleteDedicatedWebhookUrl(),

    async sendTest() {
      const url = repo.getWebhookUrl();
      if (!url) throw new HttpError(409, 'Configure um webhook antes de testar.');
      const eventId = randomUUID();
      const occurredAt = new Date().toISOString();
      const payload = {
        event: DIGEST_EVENT, eventId, test: true, title: 'Teste de aviso de validade AVCB/CLCB',
        message: 'Este é um payload de teste com dados fictícios. Nenhum certificado real foi consultado.', occurredAt,
        localDate: occurredAt.slice(0, 10), timeZone: 'UTC',
        account: { reference: 'test', label: 'Conta de teste' },
        certificates: [{ buildingId: 'exemplo-teste', buildingName: 'Edificação de exemplo (teste)', protocol: 'TESTE-0000', certificateType: 'AVCB', validUntil: occurredAt.slice(0, 10), daysRemaining: 30, thresholdDays: 30 }]
      };
      try {
        await deps.send(url, payload, `${idempotencyKey(eventId)}:test`);
        return { delivered: true, error: null as string | null };
      } catch (error) {
        return { delivered: false, error: classifyFailure(error).safeError };
      }
    },

    async resend(ownerUserId: string, deliveryId: number) {
      const state = repo.getDelivery(ownerUserId, deliveryId);
      if (!state || state.event !== DIGEST_EVENT) throw new HttpError(404, 'Envio não encontrado no log da sua conta.');
      if (state.status !== 'failed') throw new HttpError(409, state.status === 'delivered' ? 'Este aviso já foi entregue.' : 'Este aviso está em andamento.');
      if (!repo.getWebhookUrl()) throw new HttpError(409, 'Configure o webhook antes de reenviar.');
      return { id: deliveryId, ...await attempt(ownerUserId, deliveryId, 'manual') };
    }
  };
}

export type CertificateExpiryService = ReturnType<typeof createService>;
