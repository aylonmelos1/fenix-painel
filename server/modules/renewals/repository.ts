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
    listRenewals(ownerUserId: string) {
      const sourceUserIds = dataUserIds(ownerUserId);
      return db.prepare(`SELECT p.id,p.building_id,p.protocol,p.type,p.status,p.stage,p.payload,
        b.reference AS building_reference,b.municipality,h.timeline_json,d.disposition,fc.label AS source_account_name,fc.id AS source_connection_id,fc.paused AS source_account_paused
        FROM processes p JOIN buildings b ON b.id=p.building_id AND b.user_id=p.user_id
        LEFT JOIN fenix_connections fc ON fc.id=p.source_connection_id
        LEFT JOIN process_histories h ON h.user_id=p.user_id AND h.process_id=p.id
        LEFT JOIN renewal_dispositions d ON d.process_id=p.id
        WHERE p.user_id IN (${sqlMarks(sourceUserIds.length)}) AND ${ACTIVE_BUILDING_SQL} AND p.id LIKE 'technicalproject:%' AND (lower(p.type) LIKE '%avcb%' OR lower(p.type) LIKE '%clcb%')`)
        .all(...sourceUserIds) as Array<{ id:string; building_id:string; protocol:string; type:string; status:string; stage:string; payload:string; building_reference:string; municipality:string; timeline_json:string|null; disposition:string|null; source_account_name:string|null; source_connection_id:string|null; source_account_paused:number|null }>;
    }
  };
}

export type RenewalsRepository = ReturnType<typeof createRepository>;
