import type Database from 'better-sqlite3';

function sqlMarks(count: number) {
  return Array.from({ length: count }, () => '?').join(',');
}

export function createRepository(db: Database.Database) {
  function dataUserIds(ownerUserId: string) {
    const rows = db.prepare('SELECT data_user_id FROM fenix_connections WHERE owner_user_id=? ORDER BY created_at').all(ownerUserId) as Array<{ data_user_id: string }>;
    return [ownerUserId, ...rows.map((row) => row.data_user_id)];
  }

  return {
    listRequests(ownerUserId: string) {
      const sourceUserIds = dataUserIds(ownerUserId);
      return db.prepare(`SELECT r.id,r.process_id,r.remote_id,r.remote_building_id,r.building_id,r.building_reference,r.municipality,
          r.protocol,r.request_number,r.protocol_number,r.service_type,r.status,r.renewal,r.event,r.protocol_date,r.notification_number,r.acp_protocol,r.avcb_number,
          r.dae_number,r.updated_at,r.source_connection_id,fc.label AS source_account_name,fc.paused AS source_account_paused
        FROM fenix_account_requests r LEFT JOIN fenix_connections fc ON fc.id=r.source_connection_id
        WHERE r.user_id IN (${sqlMarks(sourceUserIds.length)})
        ORDER BY CASE WHEN r.protocol_date='' THEN r.updated_at ELSE r.protocol_date END DESC,r.updated_at DESC`).all(...sourceUserIds) as any[];
    }
  };
}

export type RequestsRepository = ReturnType<typeof createRepository>;
