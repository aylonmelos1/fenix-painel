import { HttpError } from '../../core/errors.js';
import { filterLocalRequestsByFenixFilters } from '../../fenix-eligibility.js';
import type { RequestsRepository } from './repository.js';

export function createService(repo: RequestsRepository) {
  return {
    listRequests(ownerUserId: string, query: Record<string, unknown>) {
      try {
        const requests = repo.listRequests(ownerUserId);
        const mapped = requests.map((item) => ({
          id: item.id, processId: item.process_id, remoteId: item.remote_id, remoteBuildingId: item.remote_building_id,
          buildingId: item.building_id || null, buildingReference: item.building_reference, municipality: item.municipality,
          protocol: item.protocol, requestNumber: item.request_number, protocolNumber: item.protocol_number,
          serviceType: item.service_type, status: item.status, renewal: item.renewal, event: item.event,
          protocolDate: item.protocol_date, notificationNumber: item.notification_number, acpProtocol: item.acp_protocol,
          avcbNumber: item.avcb_number, daeNumber: item.dae_number, updatedAt: item.updated_at,
          sourceConnectionId: item.source_connection_id, sourceAccountName: item.source_account_name || null,
          sourceAccountPaused: Boolean(item.source_account_paused)
        }));
        const hasFilter = ['tipoServico', 'serviceType', 'status', 'renovacao', 'evento', 'solicitacao', 'protocolo', 'municipio']
          .some((key) => typeof query[key] === 'string' && String(query[key]).trim() !== '');
        const filtered = hasFilter ? filterLocalRequestsByFenixFilters(mapped, {
          tipoServico: typeof query.tipoServico === 'string' ? query.tipoServico : typeof query.serviceType === 'string' ? query.serviceType : null,
          status: typeof query.status === 'string' ? query.status : null,
          renovacao: typeof query.renovacao === 'string' ? query.renovacao : null,
          evento: typeof query.evento === 'string' ? query.evento : null,
          solicitacao: typeof query.solicitacao === 'string' ? query.solicitacao : null,
          protocolo: typeof query.protocolo === 'string' ? query.protocolo : null,
          municipio: typeof query.municipio === 'string' ? query.municipio : null
        }) : mapped;
        return { requests: filtered };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Falha ao listar solicitações sincronizadas.';
        throw new HttpError(500, message);
      }
    }
  };
}

export type RequestsService = ReturnType<typeof createService>;
