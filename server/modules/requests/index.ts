import { db } from '../../core/db.js';
import { createRouter } from './controller.js';
import { createRepository } from './repository.js';
import { createService } from './service.js';

export const requestsService = createService(createRepository(db));
export const requestsRouter = createRouter(requestsService);
