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

const privateKeys = new Set(['email', 'cpf', 'cnpj', 'phone', 'telefone', 'celular', 'mobile', 'raw', 'payload', 'cookie', 'cookies', 'token', 'secret', 'ciphertext', 'encrypteddata']);

function redactPrivateData(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactPrivateData);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
    const normalized = key.toLowerCase().replace(/[^a-z]/g, '');
    return privateKeys.has(normalized) ? [] : [[key, redactPrivateData(item)]];
  }));
}

export function createIntegrationReads(db: Database.Database, services: IntegrationServices): IntegrationReads {
  const repository = createRepository(db);
  const withSync = (user: IntegrationUser, value: unknown) => redactPrivateData(
    value && typeof value === 'object' && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>), syncedAt: user.last_sync ?? null }
      : { data: value, syncedAt: user.last_sync ?? null }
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
          label: account.label,
          status: account.status,
          paused: Boolean(account.paused)
        })),
        syncedAt: user.last_sync
      });
    },
    async buildings(user) { return withSync(user, await services.buildings(user)); },
    async buildingDetail(user, buildingId) {
      const result = await services.buildingDetail(user, buildingId, { readOnly: true });
      return result ? withSync(user, result) : null;
    },
    requests(user) { return withSync(user, services.requests(user)); },
    renewals(user) { return withSync(user, services.renewals(user)); },
    notifications(user) { return withSync(user, services.notifications(user)); },
    syncStatus(user) { return withSync(user, services.syncStatus(user)); },
    log: services.log
  };
}
