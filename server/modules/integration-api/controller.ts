import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { HttpError } from '../../core/errors.js';
import { createRateLimiter } from '../../core/http.js';

export type IntegrationUser = { id: string; demo: boolean; last_sync?: string | null };
export type IntegrationReads = {
  user(userId: string): IntegrationUser | undefined;
  me(userId: string): unknown;
  buildings(user: IntegrationUser): Promise<unknown>;
  buildingDetail(user: IntegrationUser, buildingId: string, options?: { readOnly?: boolean }): Promise<unknown>;
  requests(user: IntegrationUser): unknown;
  renewals(user: IntegrationUser): unknown;
  notifications(user: IntegrationUser): unknown;
  syncStatus(user: IntegrationUser): unknown;
  log(entry: { route: string; status: number; durationMs: number; userHash: string }): void;
};

function safeEqual(left: string, right: string) {
  const leftHash = createHash('sha256').update(left).digest();
  const rightHash = createHash('sha256').update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

export function createRouter(secret: string | undefined, reads: IntegrationReads, now = () => Date.now()) {
  const router = Router();
  if (!secret) {
    router.use((_req, res) => res.status(404).json({ error: 'Não encontrado.' }));
    return router;
  }
  router.use((req, res, next) => req.method === 'GET' ? next() : res.status(404).json({ error: 'Não encontrado.' }));
  const userLimiter = createRateLimiter({ max: 60, windowMs: 60_000, key: (_req, res) => res.locals.integrationUser?.id || 'invalid' });
  const globalLimiter = createRateLimiter({ max: 600, windowMs: 60_000, key: () => 'integration-global' });
  const handle = (run: (req: Request, res: Response) => unknown | Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => {
      const started = now();
      const rawUser = req.get('X-Painel-User') || '';
      const timestamp = req.get('X-Painel-Timestamp') || '';
      const signature = req.get('X-Painel-Signature') || '';
      const route = req.path;
      const expectedHost = `127.0.0.1:${req.socket.localPort}`;
      const userHash = createHash('sha256').update(rawUser).digest('hex').slice(0, 16);
      const finish = (status: number) => reads.log({ route, status, durationMs: Math.max(0, now() - started), userHash });
      const proxyHeaders = ['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip'];
      if (proxyHeaders.some((name) => req.headers[name] !== undefined) || req.get('host') !== expectedHost) {
        finish(404);
        return res.status(404).json({ error: 'Não encontrado.' });
      }
      if (!/^\d+$/.test(rawUser)) {
        finish(404);
        return res.status(404).json({ error: 'Usuário ainda não usa o Fênix Painel.' });
      }
      if (!/^\d+$/.test(timestamp) || Math.abs(Math.floor(now() / 1000) - Number(timestamp)) > 30) {
        finish(401);
        return res.status(401).json({ error: 'Assinatura inválida.' });
      }
      const signedPath = req.originalUrl;
      const expected = createHmac('sha256', secret).update(`${rawUser}|${timestamp}|${req.method}|${signedPath}`).digest('hex');
      if (!signature || !safeEqual(signature, expected)) {
        finish(401);
        return res.status(401).json({ error: 'Assinatura inválida.' });
      }
      const userId = `fenix:${rawUser}`;
      const user = reads.user(userId);
      if (!user || user.demo || user.id !== userId) {
        finish(404);
        return res.status(404).json({ error: 'Usuário ainda não usa o Fênix Painel.' });
      }
      res.locals.integrationUser = user;
      userLimiter(req, res, (error?: unknown) => {
        if (error) return next(error instanceof HttpError ? error : new HttpError(500, 'Falha ao consultar dados do Fênix Painel.'));
        globalLimiter(req, res, (globalError?: unknown) => {
          if (globalError) return next(globalError);
          if (res.headersSent) return;
          Promise.resolve().then(() => run(req, res)).then(() => finish(res.statusCode)).catch((error) => {
            finish(error instanceof HttpError ? error.status : 500);
            next(error);
          });
        });
      });
    };

  router.get('/me', handle((_req, res) => res.json(reads.me(res.locals.integrationUser.id))));
  router.get('/buildings', handle(async (_req, res) => res.json(await reads.buildings(res.locals.integrationUser))));
  router.get('/buildings/:id', handle(async (req, res) => {
    const result = await reads.buildingDetail(res.locals.integrationUser, String(req.params.id || ''));
    if (!result) throw new HttpError(404, 'Edificação não encontrada.');
    res.json(result);
  }));
  router.get('/requests', handle((_req, res) => res.json(reads.requests(res.locals.integrationUser))));
  router.get('/renewals', handle((_req, res) => res.json(reads.renewals(res.locals.integrationUser))));
  router.get('/notifications', handle((_req, res) => res.json(reads.notifications(res.locals.integrationUser))));
  router.get('/sync/status', handle((_req, res) => res.json(reads.syncStatus(res.locals.integrationUser))));

  router.use((req, res) => res.status(404).json({ error: 'Não encontrado.' }));
  return router;
}

export function integrationSignature(secret: string, userId: string, timestamp: string, method: string, path: string) {
  return createHmac('sha256', secret).update(`${userId}|${timestamp}|${method}|${path}`).digest('hex');
}
