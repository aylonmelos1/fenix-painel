import { db } from '../../core/db.js';
import { deliverWebhook, validateWebhookUrl } from '../../webhook.js';
import { isProductionEnv } from '../../core/config.js';
import { createRouter } from './controller.js';
import { createRepository } from './repository.js';
import { createService } from './service.js';

export const certificateExpiryService = createService(createRepository(db), {
  send: (url, payload, idempotencyKey) => deliverWebhook(url, payload, isProductionEnv(), idempotencyKey),
  validateUrl: (url) => validateWebhookUrl(url, isProductionEnv()),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
});

export const certificateExpiryRouter = createRouter(certificateExpiryService);
