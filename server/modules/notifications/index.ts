import { db } from '../../core/db.js';
import { getFenixRequestQueueState } from '../../fenix.js';
import { createRouter } from './controller.js';
import { createRepository } from './repository.js';
import { createService } from './service.js';

export const notificationsService = createService(createRepository(db), { getRequestQueueState: getFenixRequestQueueState });
export const notificationsRouter = createRouter(notificationsService);
