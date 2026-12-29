import { createRouter } from './controller.js';
import { createService } from './service.js';

export function createBuildingsRouter<T>(readDashboard: (user: T) => Promise<{ buildings: unknown }>) {
  return createRouter(createService(readDashboard));
}
