import type Database from 'better-sqlite3';
import { createRouter } from './controller.js';
import { createIntegrationReads, type IntegrationServices } from './service.js';

export function createIntegrationApiRouter(secret: string | undefined, db: Database.Database, services: IntegrationServices) {
  return createRouter(secret, createIntegrationReads(db, services));
}
