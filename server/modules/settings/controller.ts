import { Router, type NextFunction, type Request, type Response } from 'express';
import { HttpError } from '../../core/errors.js';
import type { SettingsService } from './service.js';

export function createRouter(service: SettingsService) {
  const router = Router();
  const demoBlocked = (res: Response, message: string) => {
    if (res.locals.user.demo) throw new HttpError(403, message);
  };
  const handle = (run: (req: Request, res: Response) => unknown | Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve().then(() => run(req, res)).catch(next);
    };

  router.get('/settings/ai', handle((_req, res) => { res.json(service.getAi()); }));
  router.put('/settings/ai', handle((req, res) => { res.json(service.saveAi(req.body)); }));
  router.delete('/settings/ai', handle((_req, res) => { res.json(service.deleteAi()); }));

  router.get('/settings/renewals', handle((_req, res) => { res.json(service.getRenewals()); }));
  router.put('/settings/renewals', handle((req, res) => {
    demoBlocked(res, 'A janela de renovação só pode ser configurada na conta da empresa.');
    res.json(service.saveRenewals(req.body));
  }));

  router.get('/settings/process-menu-filters', handle((_req, res) => { res.json({ filters: service.processMenuFiltersFrom() }); }));
  router.put('/settings/process-menu-filters', handle((req, res) => {
    demoBlocked(res, 'Os filtros dos menus só podem ser configurados na conta Fênix da empresa.');
    res.json(service.saveProcessMenuFilters(req.body?.filters));
  }));

  router.get('/settings/preferences', handle((_req, res) => { res.json(service.getPreferences(res.locals.user.id)); }));
  router.put('/settings/preferences', handle((req, res) => { res.json(service.savePreferences(res.locals.user.id, req.body)); }));

  return router;
}
