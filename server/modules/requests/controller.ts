import { Router, type NextFunction, type Request, type Response } from 'express';
import type { RequestsService } from './service.js';

export function createRouter(service: RequestsService) {
  const router = Router();
  const handle = (run: (req: Request, res: Response) => unknown | Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve().then(() => run(req, res)).catch(next);
    };

  router.get('/requests', handle((req, res) => {
    res.json(service.listRequests(res.locals.user.id, req.query as Record<string, unknown>));
  }));

  return router;
}
