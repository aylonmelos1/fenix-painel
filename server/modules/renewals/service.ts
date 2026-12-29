import type { RenewalsRepository } from './repository.js';

export type RenewalSettingReader = (key: string) => string | undefined;

export function createService(repo: RenewalsRepository, deps: { getSetting: RenewalSettingReader; now?: () => Date }) {
  return {
    listRenewals(userId: string, archivedView: boolean) {
      const configuredMonths = Number(deps.getSetting('renewal_window_months') || 2);
      const windowMonths = Number.isInteger(configuredMonths) && configuredMonths >= 1 && configuredMonths <= 24 ? configuredMonths : 2;
      const configuredOverdueDays = Number(deps.getSetting('renewal_overdue_limit_days') ?? 60);
      const overdueLimitDays = Number.isInteger(configuredOverdueDays) && configuredOverdueDays >= 0 && configuredOverdueDays <= 365 ? configuredOverdueDays : 60;
      const rows = repo.listRenewals(userId);
      const bahiaDateParts = (date: Date) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map((part) => [part.type, part.value]));
      const todayParts = bahiaDateParts((deps.now || (() => new Date()))());
      const thisMonth = Number(todayParts.year) * 12 + Number(todayParts.month) - 1;
      const todayOrdinal = Date.UTC(Number(todayParts.year), Number(todayParts.month) - 1, Number(todayParts.day)) / 86_400_000;
      const byProtocol = new Map<string, any>();
      for (const row of rows) {
        let timeline: Array<{ label?: string; date?: string }> = [];
        try { const parsed = JSON.parse(row.timeline_json || '[]'); if (Array.isArray(parsed)) timeline = parsed; } catch {}
        const homologation = timeline.filter((event) => /homologad|aprovad|certificad/i.test(event.label || '') && event.date && Number.isFinite(Date.parse(event.date)))
          .sort((a,b) => Date.parse(b.date!) - Date.parse(a.date!))[0];
        if (!homologation) continue;
        const approvedAt = new Date(homologation.date!);
        const approvedParts = bahiaDateParts(approvedAt);
        const approvedDay = Number(approvedParts.day);
        const renewal = new Date(Date.UTC(Number(approvedParts.year) + 1, Number(approvedParts.month) - 1, approvedDay, 15));
        if (renewal.getUTCDate() !== approvedDay) renewal.setUTCDate(0);
        const renewalParts = bahiaDateParts(renewal);
        const monthDelta = Number(renewalParts.year) * 12 + Number(renewalParts.month) - 1 - thisMonth;
        const renewalOrdinal = Date.UTC(Number(renewalParts.year), Number(renewalParts.month) - 1, Number(renewalParts.day)) / 86_400_000;
        const daysUntilRenewal = renewalOrdinal - todayOrdinal;
        if (archivedView ? !row.disposition : Boolean(row.disposition) || monthDelta > windowMonths || (daysUntilRenewal < 0 && -daysUntilRenewal > overdueLimitDays)) continue;
        const key = `${row.building_id}:${row.protocol || row.id}`;
        const existing = byProtocol.get(key);
        if (existing && Date.parse(existing.homologatedAt) >= approvedAt.getTime()) continue;
        byProtocol.set(key, {
          id: row.id, buildingId: row.building_id, buildingReference: row.building_reference,
          sourceAccountName: row.source_account_name,
          sourceConnectionId: row.source_connection_id,
          sourceAccountPaused: Boolean(row.source_account_paused),
          municipality: row.municipality, protocol: row.protocol, type: row.type,
          status: row.status, stage: row.stage, homologatedAt: approvedAt.toISOString(), renewalAt: renewal.toISOString(),
          monthsUntilRenewal: monthDelta, daysUntilRenewal,
          severity: daysUntilRenewal < 0 ? 'overdue' : monthDelta <= 0 ? 'urgent' : monthDelta === 1 ? 'attention' : 'normal',
          urgency: monthDelta <= 0 ? 'current' : monthDelta === 1 ? 'next' : monthDelta === 2 ? 'upcoming' : 'later', disposition: row.disposition
        });
      }
      return { windowMonths, overdueLimitDays, renewals: [...byProtocol.values()].sort((a,b) => Date.parse(a.renewalAt)-Date.parse(b.renewalAt)) };
    }
  };
}

export type RenewalsService = ReturnType<typeof createService>;
