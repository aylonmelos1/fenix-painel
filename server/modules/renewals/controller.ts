import { Router, type NextFunction, type Request, type Response } from 'express';
import type { RenewalsService } from './service.js';

export function createRouter(service: RenewalsService) {
  const router = Router();
  const handle = (run: (req: Request, res: Response) => unknown | Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve().then(() => run(req, res)).catch(next);
    };

  router.get('/renewals', handle((req, res) => {
    res.json(service.listRenewals(res.locals.user.id, req.query.view === 'archived'));
  }));

  return router;
}
