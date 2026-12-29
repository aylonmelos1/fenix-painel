import type Database from 'better-sqlite3';
import type { IntegrationReads, IntegrationUser } from './controller.js';
import { createRepository } from './repository.js';

export type IntegrationServices = {
  buildings(user: IntegrationUser): Promise<unknown>;
  buildingDetail(user: IntegrationUser, buildingId: string, options?: { readOnly?: boolean }): Promise<unknown>;
  requests(user: IntegrationUser): unknown;
  renewals(user: IntegrationUser): unknown;
  notifications(user: IntegrationUser): unknown;
  syncStatus(user: IntegrationUser): unknown;
  log(entry: { route: string; status: number; durationMs: number; userHash: string }): void;
};

const privateKeys = new Set(['email', 'cpf', 'cnpj', 'phone', 'telefone', 'celular', 'mobile', 'raw', 'payload', 'cookie', 'cookies', 'token', 'secret', 'ciphertext', 'encrypteddata', 'sessionciphertext', 'documentciphertext', 'settingsciphertext', 'label', 'sourceaccountname', 'accountname']);

function redactPrivateData(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactPrivateData);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
    const normalized = key.toLowerCase().replace(/[^a-z]/g, '');
    return privateKeys.has(normalized) || normalized.endsWith('ciphertext') ? [] : [[key, redactPrivateData(item)]];
  }));
}

export function createIntegrationReads(db: Database.Database, services: IntegrationServices): IntegrationReads {
  const repository = createRepository(db);
  const withAccountStatuses = (userId: string, value: unknown): unknown => {
    if (Array.isArray(value)) return value.map((item) => withAccountStatuses(userId, item));
    if (!value || typeof value !== 'object') return value;
    const mapped = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withAccountStatuses(userId, item)]));
    const connectionId = mapped.sourceConnectionId;
    if (typeof connectionId === 'string') {
      const status = repository.connectionStatuses(userId).find((connection) => connection.id === connectionId)?.status;
      if (status) mapped.sourceAccountStatus = status;
    }
    return mapped;
  };
  const withSync = (user: IntegrationUser, value: unknown) => redactPrivateData(
    withAccountStatuses(user.id, value && typeof value === 'object' && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>), syncedAt: user.last_sync ?? null }
      : { data: value, syncedAt: user.last_sync ?? null })
  );
  return {
    user(userId) {
      const row = repository.user(userId);
      return row ? { id: row.id, demo: Boolean(row.demo), last_sync: row.last_sync } : undefined;
    },
    me(userId) {
      const user = repository.user(userId);
      if (!user) return redactPrivateData({ userId, accounts: [], syncedAt: null });
      return redactPrivateData({
        userId,
        accounts: repository.watchedAccounts(userId).map((account) => ({
          id: account.id,
          status: account.status,
          paused: Boolean(account.paused)
        })),
        syncedAt: user.last_sync
      });
    },
    async buildings(user) { return withSync(user, await services.buildings(user)); },
    async buildingDetail(user, buildingId) {
      const result = await services.buildingDetail(user, buildingId, { readOnly: true });
      if (!result) return null;
      const building = (result as { building?: Record<string, unknown> }).building;
      if (building && typeof building.id === 'string') {
        const state = repository.buildingConnectionState(user.id, buildingId);
        if (state) {
          building.sourceAccountStatus = state.status;
          building.sourceAccountPaused = Boolean(state.paused);
        }
      }
      return withSync(user, result);
    },
    requests(user) { return withSync(user, services.requests(user)); },
    renewals(user) { return withSync(user, services.renewals(user)); },
    notifications(user) { return withSync(user, services.notifications(user)); },
    syncStatus(user) {
      const status = services.syncStatus(user);
      const syncStatus = status && typeof status === 'object' && !Array.isArray(status) ? status as Record<string, unknown> : { data: status };
      const linkedAccounts = repository.watchedAccounts(user.id).map((account) => ({
        id: account.id,
        status: account.status,
        paused: Boolean(account.paused)
      }));
      return withSync(user, { ...syncStatus, linkedAccounts });
    },
    log: services.log
  };
}
