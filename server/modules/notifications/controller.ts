import { Router, type NextFunction, type Request, type Response } from 'express';
import type { NotificationsService } from './service.js';

export function createRouter(service: NotificationsService) {
  const router = Router();
  const handle = (run: (req: Request, res: Response) => unknown | Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve().then(() => run(req, res)).catch(next);
    };

  router.get('/sync/status', handle((_req, res) => { res.json(service.getSyncStatus(res.locals.user.id)); }));
  router.get('/notifications', handle((_req, res) => { res.json(service.listNotifications(res.locals.user.id)); }));

  return router;
}
