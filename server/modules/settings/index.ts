import { db } from '../../core/db.js';
import { getSetting, setSetting } from '../../store.js';
import { createRouter } from './controller.js';
import { createRepository } from './repository.js';
import { createService } from './service.js';

export const settingsService = createService(createRepository(db), { get: getSetting, set: setSetting });
export const settingsRouter = createRouter(settingsService);
export const userPreferences = settingsService.userPreferences;
export const processMenuFiltersFrom = settingsService.processMenuFiltersFrom;
