import type Database from 'better-sqlite3';

export function createRepository(db: Database.Database) {
  return {
    user(userId: string) {
      return db.prepare('SELECT id,demo,last_sync FROM users WHERE id=?').get(userId) as { id: string; demo: number; last_sync: string | null } | undefined;
    },
    watchedAccounts(userId: string) {
      return db.prepare('SELECT id,label,status,paused FROM fenix_connections WHERE owner_user_id=? ORDER BY created_at').all(userId) as Array<{ id: string; label: string; status: string; paused: number }>;
    }
  };
}
