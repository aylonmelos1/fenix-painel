import type Database from 'better-sqlite3';

const ACTIVE_BUILDING_SQL = `(b.source_connection_id IS NULL OR EXISTS (
  SELECT 1 FROM fenix_connection_buildings fcb
  WHERE fcb.connection_id=b.source_connection_id AND fcb.remote_building_id=b.remote_id AND fcb.selected=1
))`;

function sqlMarks(count: number) {
  return Array.from({ length: count }, () => '?').join(',');
}

export function createRepository(db: Database.Database) {
  function dataUserIds(ownerUserId: string) {
    const rows = db.prepare('SELECT data_user_id FROM fenix_connections WHERE owner_user_id=? ORDER BY created_at').all(ownerUserId) as Array<{ data_user_id: string }>;
    return [ownerUserId, ...rows.map((row) => row.data_user_id)];
  }

  return {
    listNotifications(ownerUserId: string) {
      const userIds = dataUserIds(ownerUserId);
      const visibleNotification = `n.user_id IN (${sqlMarks(userIds.length)}) AND (n.building_id IS NULL OR (b.id IS NOT NULL AND ${ACTIVE_BUILDING_SQL}))`;
      const notifications = db.prepare(`SELECT n.id,n.building_id AS buildingId,n.process_id AS processId,n.title,n.message,n.created_at AS createdAt,n.read_at AS readAt,fc.id AS sourceConnectionId,fc.label AS sourceAccountName,fc.paused AS sourceAccountPaused
        FROM notifications n LEFT JOIN fenix_connections fc ON fc.data_user_id=n.user_id AND fc.owner_user_id=?
        LEFT JOIN buildings b ON b.id=n.building_id AND b.user_id=n.user_id
        WHERE ${visibleNotification} ORDER BY n.id DESC LIMIT 50`).all(ownerUserId, ...userIds);
      const unreadCount = (db.prepare(`SELECT count(*) AS count FROM notifications n LEFT JOIN buildings b ON b.id=n.building_id AND b.user_id=n.user_id
        WHERE ${visibleNotification} AND n.read_at IS NULL`).get(...userIds) as { count: number }).count;
      return { notifications, unreadCount };
    },
    getSyncState(userId: string) {
      const lastSync = (db.prepare('SELECT last_sync FROM users WHERE id=?').get(userId) as { last_sync: string | null } | undefined)?.last_sync ?? null;
      const latestSync = db.prepare('SELECT status,started_at,completed_at,message FROM sync_runs WHERE user_id=? ORDER BY id DESC LIMIT 1').get(userId) as { status: string; started_at: string; completed_at: string | null; message: string } | undefined;
      const history = db.prepare('SELECT status,started_at,completed_at,total_count,processed_count,failed_count,message FROM history_refresh_state WHERE user_id=?').get(userId) as { status: string; started_at: string | null; completed_at: string | null; total_count: number; processed_count: number; failed_count: number; message: string } | undefined;
      return { lastSync, latestSync, history };
    }
  };
}

export type NotificationsRepository = ReturnType<typeof createRepository>;
