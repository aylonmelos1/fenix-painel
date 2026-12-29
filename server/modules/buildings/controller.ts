import { Router, type NextFunction, type Request, type Response } from 'express';

export function createRouter<T>(service: { listBuildings(user: T): Promise<{ buildings: unknown }> }) {
  const router = Router();
  const handle = (run: (req: Request, res: Response) => unknown | Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve().then(() => run(req, res)).catch(next);
    };

  router.get('/buildings', handle(async (_req, res) => {
    res.json(await service.listBuildings(res.locals.user));
  }));

  return router;
}
