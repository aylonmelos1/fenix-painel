import { db } from '../../core/db.js';
import { Logger } from 'tslog';
import { getFenixEdificationClientData } from '../../fenix.js';
import { resolveFenixBuildingRemoteId } from '../../fenix-project-edit.js';
import { getOdooProject, isOdooConfigured } from '../../odoo.js';
import { deliverWebhook, validateWebhookUrl } from '../../webhook.js';
import { isProductionEnv } from '../../core/config.js';
import { createRouter } from './controller.js';
import { createRepository } from './repository.js';
import { createService } from './service.js';

const logger = new Logger({ name: 'certificate-expiry', minLevel: 3 });

export const certificateExpiryService = createService(createRepository(db), {
  fetchClientData: async (dataUserId, building) => {
    const remoteId = resolveFenixBuildingRemoteId(building);
    return remoteId ? getFenixEdificationClientData(dataUserId, remoteId) : null;
  },
  fetchOdooPartner: async (projectId) => {
    if (!isOdooConfigured()) return null;
    const customer = (await getOdooProject(projectId))?.project.customer;
    return Array.isArray(customer) ? { id: Number(customer[0]) || null, name: typeof customer[1] === 'string' ? customer[1] : null } : null;
  },
  warn: (message, meta) => logger.warn(message, meta),
  info: (message, meta) => logger.info(message, meta),
  send: (url, payload, idempotencyKey) => deliverWebhook(url, payload, isProductionEnv(), idempotencyKey),
  validateUrl: (url) => validateWebhookUrl(url, isProductionEnv()),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
});

export const certificateExpiryRouter = createRouter(certificateExpiryService);
