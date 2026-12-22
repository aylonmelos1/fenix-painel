import { db } from '../../core/db.js';
import { getSetting } from '../../store.js';
import { createRouter } from './controller.js';
import { createRepository } from './repository.js';
import { createService } from './service.js';

export const renewalsService = createService(createRepository(db), { getSetting });
export const renewalsRouter = createRouter(renewalsService);
