import type Database from 'better-sqlite3';

export function createRepository(db: Database.Database) {
  return {
    user(userId: string) {
      return db.prepare('SELECT id,demo,last_sync FROM users WHERE id=?').get(userId) as { id: string; demo: number; last_sync: string | null } | undefined;
    },
    connectionStatuses(userId: string) {
      return db.prepare('SELECT id,status FROM fenix_connections WHERE owner_user_id=?').all(userId) as Array<{ id: string; status: string }>;
    },
    buildingConnectionState(userId: string, buildingId: string) {
      return db.prepare('SELECT fc.status,fc.paused FROM buildings b JOIN fenix_connections fc ON fc.id=b.source_connection_id WHERE b.id=? AND fc.owner_user_id=?').get(buildingId, userId) as { status: string; paused: number } | undefined;
    },
    watchedAccounts(userId: string) {
      return db.prepare('SELECT id,label,status,paused FROM fenix_connections WHERE owner_user_id=? ORDER BY created_at').all(userId) as Array<{ id: string; label: string; status: string; paused: number }>;
    }
  };
}
