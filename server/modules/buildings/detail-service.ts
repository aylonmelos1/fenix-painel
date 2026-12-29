export function createBuildingDetailService(deps: Record<string, any>) {
  return {
    async getBuildingDetail(user: any, buildingId: string, options: { readOnly?: boolean } = {}) {
      
        const building = deps.ownedBuilding(user.id, String(buildingId || ''));
        if (!building) return null;
        const storedProcesses = deps.db.prepare(`SELECT p.* FROM processes p WHERE p.building_id=? AND p.user_id=? ORDER BY p.updated_at DESC`).all(building.id, building.data_user_id) as any[];
        const processes = deps.deduplicateProcesses(storedProcesses);
        const notifiedProtocols = new Set(storedProcesses.filter((item: any) => item.id.startsWith('request:') && /notificad/i.test(`${item.status} ${item.stage}`)).map((item) => item.protocol));
        let officialProfile: any = null;
        let projectProfile: any = null;
        if (!user.demo) {
          try { officialProfile = await deps.getFenixEdificationProfile(building.data_user_id, building.remote_id || building.id); }
          catch (error: any) { deps.logger.info('Cadastro detalhado da edificação indisponível', { status: error instanceof deps.FenixError ? error.status : undefined }); }
          const relatedProject = processes.find((item: any) => item.id.startsWith('technicalproject:') && /\bacp\b/i.test(item.type)) || processes.find((item: any) => item.id.startsWith('technicalproject:'));
          if (relatedProject) {
            try { projectProfile = await deps.getTechnicalProjectBuildingProfile(building.data_user_id, relatedProject.remote_id || relatedProject.id.slice('technicalproject:'.length)); }
            catch (error: any) { deps.logger.info('Dados técnicos complementares indisponíveis', { status: error instanceof deps.FenixError ? error.status : undefined }); }
          }
        }
        const parsed = processes.map((item: any) => {
          let payload: any = {};
          try { payload = JSON.parse(item.payload); } catch {}
          const rawDocs = payload.documents || payload.documentos || payload.files || payload.anexos || [];
          const documents: Array<{ id: string; name: string; type: string; date?: string; available: boolean; source?: 'fenix'; processId?: string; kind?: 'certificate' | 'protocol' | 'dae' | 'notification'; daeId?: string; status?: string; availabilityMessage?: string }> = (Array.isArray(rawDocs) ? rawDocs : []).map((doc: any, index: number) => typeof doc === 'string'
            ? { id: `${item.id}-doc-${index}`, name: doc, type: 'Documento do processo', date: item.updated_at, available: false, status: user.demo ? 'demo' : 'metadata_only', availabilityMessage: user.demo ? 'Arquivo ilustrativo; a demonstração não contém o PDF.' : 'O Fênix informou o anexo, mas não forneceu uma rota de download validada.' }
            : { id: String(doc.id || `${item.id}-doc-${index}`), name: String(doc.name || doc.nome || doc.filename || 'Documento'), type: String(doc.tipo || doc.type || 'Anexo'), date: String(doc.created_at || doc.data || item.updated_at), available: Boolean(!user.demo && (doc.download_url || doc.url)), status: user.demo ? 'demo' : 'metadata_only', availabilityMessage: user.demo ? 'Arquivo ilustrativo; a demonstração não contém o PDF.' : 'O Fênix informou o anexo, mas o painel ainda não possui uma rota de download validada para ele.' });
          const notificationAvailable = !user.demo && (item.id.startsWith('request:') || item.id.startsWith('technicalproject:')) && (/notificad/i.test(`${item.status} ${item.stage}`) || (item.id.startsWith('technicalproject:') && notifiedProtocols.has(item.protocol)));
          if (notificationAvailable) documents.push({
            id: `${item.id}-notification`, name: 'Notificação oficial', type: 'Notificação · Fênix',
            date: item.updated_at, available: true, source: 'fenix', processId: item.id, kind: 'notification'
          });
          const timeline = Array.isArray(payload.timeline) ? payload.timeline : [];
          return { id: item.id, remoteId: item.remote_id || item.id.slice(item.id.indexOf(':') + 1), protocol: item.protocol, type: item.type, status: item.status, stage: item.stage, notifiedBy: item.notified_by || '', updatedAt: item.updated_at, documents, timeline, raw: payload };
        });
        const enriched = await Promise.all(parsed.map(async (item: any) => {
          if (user.demo || !item.id.startsWith('technicalproject:')) return item;
          let result = item;
          if (!item.timeline.length) {
            const timeline = deps.storedTechnicalTimeline(building.data_user_id, item.id);
            if (timeline.length) result = { ...result, timeline };
          }
          try {
            const daes = await deps.getTechnicalProjectDaes(building.data_user_id, item.remoteId);
            if (daes.length) result = { ...result, documents: [...result.documents, ...daes.map((dae: any) => ({
              id: `${item.id}-dae-${dae.id}`, name: dae.type, type: 'Documento de arrecadação (DAE) · Fênix',
              date: dae.paymentDate || dae.dueDate, available: dae.available, source: 'fenix' as const,
              processId: item.id, kind: 'dae' as const, daeId: dae.id, status: dae.status,
              availabilityMessage: dae.available ? undefined : 'A emissão deste DAE exige uma etapa manual no portal da SEFAZ-BA.'
            }))] };
          } catch (error: any) {
            deps.logger.info('Metadados de DAE indisponíveis', { status: error instanceof deps.FenixError ? error.status : undefined });
            const missing = error instanceof deps.FenixError && error.status === 404;
            const unauthorized = error instanceof deps.FenixError && error.status === 401;
            if (unauthorized && !options.readOnly) {
              if (building.source_connection_id) deps.db.prepare("UPDATE fenix_connections SET status='reauth_required',updated_at=? WHERE id=?").run(new Date().toISOString(), building.source_connection_id);
              else deps.markUserFenixSessionExpired(building.data_user_id, 'Sessão do Fênix expirada. Reconecte sua conta em Configurações.');
            }
            result = { ...result, documents: [...result.documents, {
              id: `${item.id}-dae-metadata`, name: 'Metadados de DAE', type: 'Documento de arrecadação · Fênix',
              date: item.updatedAt, available: false, source: 'fenix' as const, processId: item.id,
              kind: 'dae' as const, status: missing ? 'metadata_missing' : 'metadata_error',
              availabilityMessage: missing ? 'O Fênix não retornou DAE para este processo.' : unauthorized ? 'Sessão do Fênix expirada. Reconecte sua conta em Configurações.' : 'Falha ao consultar os metadados do DAE. Tente consultar novamente.'
            }] };
          }
          try {
            const protocolReceipt = await deps.getTechnicalProjectProtocolReceiptInfo(building.data_user_id, item.remoteId);
            if (protocolReceipt) result = { ...result, documents: [...result.documents, {
              id: `${item.id}-protocol-receipt`, name: protocolReceipt.filename, type: 'Comprovante de protocolo · Fênix',
              date: item.updatedAt, available: true, source: 'fenix' as const, processId: item.id, kind: 'protocol' as const
            }] };
          } catch (error: any) {
            deps.logger.info('Comprovante de protocolo oficial indisponível', { status: error instanceof deps.FenixError ? error.status : undefined });
            const missing = error instanceof deps.FenixError && error.status === 404;
            const unauthorized = error instanceof deps.FenixError && error.status === 401;
            if (unauthorized && !options.readOnly) {
              if (building.source_connection_id) deps.db.prepare("UPDATE fenix_connections SET status='reauth_required',updated_at=? WHERE id=?").run(new Date().toISOString(), building.source_connection_id);
              else deps.markUserFenixSessionExpired(building.data_user_id, 'Sessão do Fênix expirada. Reconecte sua conta em Configurações.');
            }
            result = { ...result, documents: [...result.documents, {
              id: `${item.id}-protocol-metadata`, name: 'Comprovante de protocolo', type: 'Documento oficial · Fênix',
              date: item.updatedAt, available: false, source: 'fenix' as const, processId: item.id,
              kind: 'protocol' as const, status: missing ? 'metadata_missing' : 'metadata_error',
              availabilityMessage: missing ? 'O Fênix não disponibilizou comprovante para este processo.' : unauthorized ? 'Sessão do Fênix expirada. Reconecte sua conta em Configurações.' : 'Falha ao consultar o comprovante. Tente consultar novamente.'
            }] };
          }
          return result;
        }));
        const projectByCertificate = new Map<string, any>();
        for (const candidate of processes.filter(deps.isApprovedProcess)) {
          const project = candidate.id.startsWith('technicalproject:') ? candidate : processes.find((item: any) =>
            item.id.startsWith('technicalproject:') && item.protocol === candidate.protocol);
          if (project) projectByCertificate.set(project.id, project);
        }
        const certificateEntries = await Promise.all([...projectByCertificate.values()].map(async (project) => {
          try {
            const certificate = await deps.getTechnicalProjectCertificateInfo(building.data_user_id, project.remote_id || project.id.slice('technicalproject:'.length), { allowPostFallback: !options.readOnly });
            return certificate ? { processId: project.id, certificate } : null;
          } catch (error: any) {
            deps.logger.info('Certificado oficial indisponível', { status: error instanceof deps.FenixError ? error.status : undefined });
            const missing = error instanceof deps.FenixError && error.status === 404;
            const unauthorized = error instanceof deps.FenixError && error.status === 401;
            if (unauthorized && !options.readOnly) {
              if (building.source_connection_id) deps.db.prepare("UPDATE fenix_connections SET status='reauth_required',updated_at=? WHERE id=?").run(new Date().toISOString(), building.source_connection_id);
              else deps.markUserFenixSessionExpired(building.data_user_id, 'Sessão do Fênix expirada. Reconecte sua conta em Configurações.');
            }
            return { processId: project.id, certificate: null, issue: {
              id: `${project.id}-certificate-metadata`, name: 'Certificado de aprovação', type: 'Documento oficial · Fênix',
              available: false, source: 'fenix' as const, processId: project.id, kind: 'certificate' as const,
              status: missing ? 'metadata_missing' : 'metadata_error',
              availabilityMessage: missing ? 'O Fênix não retornou certificado para este processo.' : unauthorized ? 'Sessão do Fênix expirada. Reconecte sua conta em Configurações.' : 'Falha ao consultar o certificado oficial. Tente consultar novamente.'
            } };
          }
        }));
        const certificateByProcess = new Map(certificateEntries.filter((entry: any) => entry?.certificate).map((entry: any) => [entry.processId, entry.certificate]));
        const certificateIssues = new Map(certificateEntries.filter((entry: any) => entry?.issue).map((entry: any) => [entry.processId, entry.issue]));
        const withCertificates = enriched.map((item: any) => {
          const certificate = certificateByProcess.get(item.id);
          const issue = certificateIssues.get(item.id);
          const enrichedItem = certificate ? { ...item, documents: [...item.documents, { id: `${item.id}-certificate`, name: certificate.filename, type: 'Certificado de aprovação · Fênix', available: true, source: 'fenix' as const, processId: item.id, kind: 'certificate' as const }] }
            : issue ? { ...item, documents: [...item.documents, issue] } : item;
          const fenixActions = deps.computeFenixProcessActions({
            process: {
              ...enrichedItem,
              payload: enrichedItem.raw,
              validUntil: projectProfile?.validUntil
            },
            buildingId: building.id
          });
          return { ...enrichedItem, fenixActions };
        });
        return { building: {
          id: building.id, reference: building.reference, municipality: building.municipality, address: officialProfile?.address || projectProfile?.address || building.address,
          sourceAccountName: building.source_account_name || null,
          area: officialProfile?.totalArea || projectProfile?.totalArea || building.area,
          floors: officialProfile?.floors || projectProfile?.floors || building.floors,
          height: officialProfile?.height || projectProfile?.height || building.height,
          technicalFacts: projectProfile?.technicalFacts || [],
          use: officialProfile?.use || projectProfile?.use || '',
          totalArea: officialProfile?.totalArea || projectProfile?.totalArea,
          buildingArea: officialProfile?.buildingArea || projectProfile?.buildingArea,
          areaToBeBuilt: officialProfile?.areaToBeBuilt || projectProfile?.areaToBeBuilt,
          validUntil: projectProfile?.validUntil || ''
        }, processes: withCertificates };
    }
  };
}
