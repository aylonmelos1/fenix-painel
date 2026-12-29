import { Router, type NextFunction, type Request, type Response } from 'express';
import { HttpError } from '../../core/errors.js';
import type { CertificateExpiryService } from './service.js';

export function createRouter(service: CertificateExpiryService) {
  const router = Router();
  const demoBlocked = (res: Response) => {
    if (res.locals.user.demo) throw new HttpError(403, 'Os avisos de validade só podem ser configurados na conta da empresa.');
  };
  const handle = (run: (req: Request, res: Response) => unknown | Promise<unknown>) =>
    (req: Request, res: Response, next: NextFunction) => {
      Promise.resolve().then(() => run(req, res)).catch(next);
    };

  router.get('/settings/certificate-expiry', handle((_req, res) => {
    res.json({ settings: service.getSettings(), lastCheck: service.getLastCheck(res.locals.user.id) });
  }));

  router.put('/settings/certificate-expiry', handle((req, res) => {
    demoBlocked(res);
    res.json({ settings: service.saveSettings(req.body?.settings) });
  }));

  router.get('/settings/certificate-expiry/webhook', handle((_req, res) => {
    res.json({ configured: service.hasDedicatedWebhook() });
  }));

  router.put('/settings/certificate-expiry/webhook', handle(async (req, res) => {
    demoBlocked(res);
    await service.saveDedicatedWebhook(req.body?.url);
    res.json({ configured: true, message: 'Webhook dedicado salvo.' });
  }));

  router.delete('/settings/certificate-expiry/webhook', handle((_req, res) => {
    demoBlocked(res);
    service.removeDedicatedWebhook();
    res.json({ configured: false });
  }));

  router.post('/settings/certificate-expiry/webhook/test', handle(async (_req, res) => {
    demoBlocked(res);
    const result = await service.sendTest();
    res.status(result.delivered ? 200 : 502).json({ ...result, message: result.delivered ? 'Payload de teste enviado com sucesso.' : 'O envio de teste falhou.' });
  }));

  router.post('/certificate-expiry/deliveries/:id/resend', handle(async (req, res) => {
    demoBlocked(res);
    const deliveryId = Number(req.params.id);
    if (!Number.isSafeInteger(deliveryId) || deliveryId < 1) throw new HttpError(400, 'Identificador de envio inválido.');
    const result = await service.resend(res.locals.user.id, deliveryId);
    res.status(result.delivered ? 200 : 502).json({ ...result, message: result.delivered ? 'Aviso reenviado com sucesso.' : 'O reenvio falhou.' });
  }));

  return router;
}
