import type { NotificationsRepository } from './repository.js';

export type FenixRequestQueueState = {
  queued: number;
  recentCount: number;
  limitPerMinute: number;
};

export function createService(repo: NotificationsRepository, deps: { getRequestQueueState: () => FenixRequestQueueState }) {
  return {
    listNotifications: (ownerUserId: string) => repo.listNotifications(ownerUserId),
    getSyncStatus(userId: string) {
      const requestQueue = deps.getRequestQueueState();
      const { lastSync, latestSync, history } = repo.getSyncState(userId);
      if (latestSync?.status === 'running') return { status: 'running', startedAt: latestSync.started_at, lastSync, phase: 'sync', total: history?.total_count || 0, processed: history?.processed_count || 0, failed: history?.failed_count || 0, message: 'Sincronizando os dados do Fênix.', requestQueue };
      if (latestSync?.status === 'error' && (!history?.completed_at || Date.parse(latestSync.completed_at || '') > Date.parse(history.completed_at))) return { status: 'error', startedAt: latestSync.started_at, completedAt: latestSync.completed_at, lastSync, phase: 'sync', total: 0, processed: 0, failed: 0, message: latestSync.message, requestQueue };
      return history ? { status: history.status, startedAt: history.started_at, completedAt: history.completed_at, lastSync, phase: 'history', total: history.total_count, processed: history.processed_count, failed: history.failed_count, message: history.message, requestQueue } : { status: 'idle', startedAt: null, completedAt: null, lastSync, phase: null, total: 0, processed: 0, failed: 0, message: '', requestQueue };
    }
  };
}

export type NotificationsService = ReturnType<typeof createService>;
